// Supabase Edge Function: support-reply-email   (OPTIONAL)
// -----------------------------------------------------------------------------
// Emails an administrator's support reply to the person who wrote in (works for
// guests too, because the original message stores their email).
//
// Not active until you configure an email provider. Required secrets
// (server-side only — never put these in VITE_ variables):
//   RESEND_API_KEY       API key from https://resend.com (free tier available)
//   SUPPORT_FROM_EMAIL   verified sender, e.g. "Job Lagbe Support <support@yourdomain.com>"
// Set them with:
//   npx supabase secrets set RESEND_API_KEY=... SUPPORT_FROM_EMAIL="Job Lagbe Support <support@yourdomain.com>" --project-ref <ref>
// Deploy:
//   npx supabase functions deploy support-reply-email --project-ref <ref>
//
// Safety:
//   - The caller must be an active admin (checked server-side on every call).
//   - Each reply is claimed atomically (pending → sending) before sending, so
//     the same reply can never be emailed twice, even if the button is
//     clicked twice or the request is retried.
// -----------------------------------------------------------------------------
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed.' })

  const url = Deno.env.get('SUPABASE_URL')!
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authHeader = req.headers.get('Authorization') ?? ''
  const jwt = authHeader.replace(/^Bearer\s+/i, '')
  if (!jwt) return json(401, { error: 'Missing authorization.' })

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } })
  const { data: u } = await userClient.auth.getUser(jwt)
  if (!u.user) return json(401, { error: 'Invalid session.' })

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: me } = await admin.from('profiles').select('role, is_suspended').eq('id', u.user.id).maybeSingle()
  if (!me || me.role !== 'admin' || me.is_suspended) return json(403, { error: 'Administrator access required.' })

  let body: { replyId?: string; ping?: boolean }
  try { body = await req.json() } catch { return json(400, { error: 'Invalid JSON.' }) }

  const apiKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('SUPPORT_FROM_EMAIL')
  if (body.ping) return json(200, { ok: true, configured: !!(apiKey && from) })

  const replyId = String(body.replyId ?? '')
  if (!UUID_RE.test(replyId)) return json(400, { error: 'Invalid reply id.' })

  if (!apiKey || !from) {
    await admin.from('contact_message_replies').update({ email_status: 'not_configured' }).eq('id', replyId).eq('email_status', 'pending')
    return json(200, { ok: false, status: 'not_configured', message: 'Email provider is not configured. The reply is saved in-app only.' })
  }

  // Atomic claim: only one request can move this reply from pending/failed to sending.
  const { data: claimed } = await admin.from('contact_message_replies')
    .update({ email_status: 'sending', email_error: null })
    .eq('id', replyId).eq('sender_role', 'admin').in('email_status', ['pending', 'failed', 'not_configured'])
    .select('id, body, message_id').maybeSingle()
  if (!claimed) return json(200, { ok: false, status: 'already_handled', message: 'This reply was already emailed or is being emailed.' })

  const { data: msg } = await admin.from('contact_messages').select('name, email, subject, message').eq('id', claimed.message_id).maybeSingle()
  if (!msg?.email) {
    await admin.from('contact_message_replies').update({ email_status: 'failed', email_error: 'The original message has no email address.' }).eq('id', replyId)
    return json(200, { ok: false, status: 'failed', message: 'No recipient email address.' })
  }

  const subject = `Re: ${msg.subject || 'Your message to Job Lagbe'}`
  const html = `<p>Hi ${esc(msg.name || 'there')},</p>
<p style="white-space:pre-wrap">${esc(claimed.body)}</p>
<hr><p style="color:#666;font-size:13px">Your original message:<br><span style="white-space:pre-wrap">${esc(msg.message ?? '')}</span></p>
<p style="color:#666;font-size:13px">— Job Lagbe Support. If you have an account, you can also read and answer this conversation under My messages.</p>`

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `support-reply-${replyId}` },
      body: JSON.stringify({ from, to: [msg.email], subject, html, text: `${claimed.body}\n\n— Job Lagbe Support` }),
    })
    if (!res.ok) throw new Error(`Email provider returned ${res.status}: ${(await res.text()).slice(0, 300)}`)
    await admin.from('contact_message_replies').update({ email_status: 'sent', email_sent_at: new Date().toISOString() }).eq('id', replyId)
    return json(200, { ok: true, status: 'sent' })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error'
    await admin.from('contact_message_replies').update({ email_status: 'failed', email_error: message.slice(0, 500) }).eq('id', replyId)
    return json(200, { ok: false, status: 'failed', message })
  }
})
