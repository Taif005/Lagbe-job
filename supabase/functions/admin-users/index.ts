// Supabase Edge Function: admin-users
// -----------------------------------------------------------------------------
// Trusted server-side operations that the browser must never do itself because
// they require the service-role key:
//   - ping     : health check used by the admin Settings page
//   - suspend  : ban the user in Supabase Auth + flag profiles.is_suspended
//   - restore  : lift the Auth ban + clear the profile flag
//   - delete   : permanently delete an account that has NO jobs, applications
//                or resumes (accounts with history must be suspended instead)
//
// The caller must send their own user JWT (supabase.functions.invoke does this
// automatically). The function re-verifies that the caller is an active admin
// on every request. SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are provided automatically by Supabase.
//
// Deploy:  npx supabase functions deploy admin-users --project-ref <ref>
// -----------------------------------------------------------------------------
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type Action = 'ping' | 'suspend' | 'restore' | 'delete'
type Body = { action?: Action; userId?: string; reason?: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed.' })

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anonKey || !serviceKey) return json(500, { error: 'Function is missing Supabase environment variables.' })

  // 1. Who is calling? Verify the JWT with Supabase Auth.
  const authHeader = req.headers.get('Authorization') ?? ''
  const jwt = authHeader.replace(/^Bearer\s+/i, '')
  if (!jwt) return json(401, { error: 'Missing authorization.' })

  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } })
  const { data: userData, error: userError } = await userClient.auth.getUser(jwt)
  if (userError || !userData.user) return json(401, { error: 'Invalid or expired session.' })
  const callerId = userData.user.id

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // 2. Is the caller an active admin? (checked server-side, every request)
  const { data: callerProfile, error: callerError } = await admin
    .from('profiles').select('role, is_suspended').eq('id', callerId).maybeSingle()
  if (callerError) return json(500, { error: `Could not verify administrator: ${callerError.message}` })
  if (!callerProfile || callerProfile.role !== 'admin' || callerProfile.is_suspended) {
    return json(403, { error: 'Administrator access required.' })
  }

  // 3. Validate input.
  let body: Body
  try { body = await req.json() } catch { return json(400, { error: 'Invalid JSON body.' }) }
  const action = body.action
  if (action === 'ping') return json(200, { ok: true })
  if (action !== 'suspend' && action !== 'restore' && action !== 'delete') return json(400, { error: 'Unknown action.' })
  const userId = String(body.userId ?? '')
  if (!UUID_RE.test(userId)) return json(400, { error: 'Invalid user id.' })
  if (userId === callerId) return json(400, { error: 'You cannot perform this action on your own account.' })
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : ''

  const { data: target, error: targetError } = await admin
    .from('profiles').select('id, role, full_name').eq('id', userId).maybeSingle()
  if (targetError) return json(500, { error: targetError.message })

  const audit = (auditAction: string, details: Record<string, unknown>) =>
    admin.from('admin_audit_log').insert({
      admin_id: callerId, action: auditAction, target_table: 'auth.users', target_id: userId, details,
    })

  if (action === 'suspend' || action === 'restore') {
    if (!target) return json(404, { error: 'Profile not found.' })
    const suspend = action === 'suspend'
    const { error: banError } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: suspend ? '876000h' : 'none',
    })
    if (banError) return json(500, { error: `Auth update failed: ${banError.message}` })

    const { error: profileError } = await admin.from('profiles').update({
      is_suspended: suspend,
      suspended_reason: suspend ? (reason || null) : null,
    }).eq('id', userId)
    if (profileError) return json(500, { error: `Auth updated, but profile flag failed: ${profileError.message}` })

    await audit(suspend ? 'auth_suspend' : 'auth_restore', { reason: reason || null, name: target.full_name })
    return json(200, { ok: true, authLevel: true })
  }

  // action === 'delete'
  if (target?.role === 'admin') return json(400, { error: 'Change this administrator to another role before deleting the account.' })

  const counts = await Promise.all([
    admin.from('jobs').select('id', { count: 'exact', head: true }).eq('recruiter_id', userId),
    admin.from('applications').select('id', { count: 'exact', head: true }).eq('employee_id', userId),
    admin.from('resumes').select('id', { count: 'exact', head: true }).eq('employee_id', userId),
  ])
  const failed = counts.find((r) => r.error)
  if (failed?.error) return json(500, { error: failed.error.message })
  const [jobs, applications, resumes] = counts.map((r) => r.count ?? 0)
  if (jobs + applications + resumes > 0) {
    return json(409, {
      error: `This account has ${jobs} job(s), ${applications} application(s) and ${resumes} resume(s). Suspend it instead so platform history is preserved.`,
    })
  }

  // Remove only personal, non-historical rows that belong to the user.
  const cleanup = await Promise.all([
    admin.from('saved_jobs').delete().eq('employee_id', userId),
    admin.from('notifications').delete().eq('user_id', userId),
  ])
  const cleanupError = cleanup.find((r) => r.error)?.error
  if (cleanupError) return json(500, { error: `Cleanup failed: ${cleanupError.message}` })

  await audit('auth_delete', { name: target?.full_name ?? null, role: target?.role ?? null })

  let { error: deleteError } = await admin.auth.admin.deleteUser(userId)
  if (deleteError && target) {
    // If profiles.id does not cascade from auth.users, remove the profile first and retry.
    const { error: profileDeleteError } = await admin.from('profiles').delete().eq('id', userId)
    if (profileDeleteError) return json(500, { error: `Could not delete profile: ${profileDeleteError.message}` })
    ;({ error: deleteError } = await admin.auth.admin.deleteUser(userId))
  }
  if (deleteError) return json(500, { error: `Could not delete auth user: ${deleteError.message}` })

  // Remove any leftover profile row (no-op when the FK cascades).
  await admin.from('profiles').delete().eq('id', userId)
  return json(200, { ok: true })
})
