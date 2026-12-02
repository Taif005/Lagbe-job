import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { AuthInfo, CountEmbed, Resume } from './types'

export function db(): SupabaseClient {
  if (!supabase) throw new Error('Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.')
  return supabase
}

type MaybePgError = { message?: string; code?: string; details?: string | null; hint?: string | null }

/** Turn any thrown value / Supabase error into a readable message. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!error) return fallback
  if (typeof error === 'string') return error
  const e = error as MaybePgError
  if (e.code === 'PGRST202' || e.code === '42883') return 'A required database function is missing. Apply the admin SQL migration (see ADMIN_SETUP.md).'
  if (e.code === '42703') return `A required database column is missing. Apply the admin SQL migration (see ADMIN_SETUP.md). (${e.message ?? ''})`
  if (e.code === '42501') return e.message || 'You do not have permission to do that.'
  if (e.message) return e.message
  return fallback
}

/** True when the error means the admin migration has not been applied yet. */
export function isMissingMigration(error: unknown): boolean {
  const code = (error as MaybePgError | null)?.code
  return code === 'PGRST202' || code === '42883' || code === '42703' || code === 'PGRST205'
}

/** Strip characters that would break PostgREST `or()` / ilike filter syntax. */
export function cleanSearch(value: string): string {
  return value.replace(/[%_*,()\\:"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}

export function ilikeOr(columns: string[], term: string): string {
  const t = cleanSearch(term)
  return columns.map((c) => `${c}.ilike.%${t}%`).join(',')
}

export function embedCount(value: CountEmbed | undefined): number {
  return Array.isArray(value) && value.length > 0 ? Number(value[0].count) || 0 : 0
}

/** PostgREST may return a to-one embed as an object or a single-item array. */
export function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return '—'
  const diff = Date.now() - new Date(value).getTime()
  const minutes = Math.round(diff / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days}d ago`
  return formatDate(value)
}

export function formatSalary(min: number | null, max: number | null): string {
  const f = (n: number) => n.toLocaleString()
  if (min == null && max == null) return '—'
  if (min != null && max != null) return `${f(min)} – ${f(max)}`
  return min != null ? `From ${f(min)}` : `Up to ${f(max as number)}`
}

/** yyyy-mm-dd for <input type="date"> in UTC. */
export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function daysAgo(n: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - n)
  return isoDay(d)
}

/** Inclusive end-of-day bound for a yyyy-mm-dd filter. */
export function endOfDayIso(day: string): string {
  return new Date(`${day}T23:59:59.999Z`).toISOString()
}

export function startOfDayIso(day: string): string {
  return new Date(`${day}T00:00:00.000Z`).toISOString()
}

export const roleLabel = (role: string | null | undefined): string =>
  role === 'employee' ? 'Applicant' : role === 'recruiter' ? 'Recruiter' : role === 'admin' ? 'Admin' : role || 'Unknown'

export function initials(name: string | null | undefined): string {
  const parts = (name || '?').trim().split(/\s+/).slice(0, 2)
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '?'
}

/** Only allow http(s) URLs to be rendered as links/images. */
export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

/** Fetch auth emails for a list of profile ids (admin-only RPC). Returns an empty map on failure. */
export async function fetchAuthInfo(ids: string[]): Promise<Map<string, AuthInfo>> {
  const unique = [...new Set(ids)].slice(0, 200)
  if (unique.length === 0) return new Map()
  const { data, error } = await db().rpc('admin_get_user_emails', { p_ids: unique })
  if (error || !data) return new Map()
  return new Map((data as AuthInfo[]).map((row) => [row.id, row]))
}

/**
 * Open a private resume with a 60-second signed URL. RLS on both the
 * `resumes` row and the storage object must authorize the admin.
 */
export async function openResumeFile(resume: Pick<Resume, 'id'>): Promise<void> {
  const client = db()
  const { data: row, error } = await client
    .from('resumes').select('id, storage_path').eq('id', resume.id).maybeSingle()
  if (error) throw error
  if (!row) throw new Error('Resume not found or you are not authorized to view it.')
  // Open the tab synchronously-ish to reduce popup blocking.
  const { data, error: urlError } = await client.storage.from('resumes').createSignedUrl(row.storage_path, 60)
  if (urlError) throw new Error(`Storage refused access: ${urlError.message}. Check the admin storage policy in the migration.`)
  window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
}

const PREFS_KEY = 'joblagbe.admin.prefs'
export type AdminPrefs = { pageSize: number; sidebarCollapsed: boolean }
export const defaultPrefs: AdminPrefs = { pageSize: 20, sidebarCollapsed: false }

export function loadPrefs(): AdminPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return defaultPrefs
    const parsed = JSON.parse(raw) as Partial<AdminPrefs>
    return {
      pageSize: [10, 20, 50].includes(Number(parsed.pageSize)) ? Number(parsed.pageSize) : defaultPrefs.pageSize,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
    }
  } catch {
    return defaultPrefs
  }
}

export function savePrefs(prefs: AdminPrefs): void {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch { /* storage unavailable */ }
}

export type EdgeResult = { ok: true } | { ok: false; unreachable: boolean; message: string }

/**
 * Call the `admin-users` Edge Function (service-role work happens server-side).
 * `unreachable` is true when the function is not deployed / cannot be reached.
 */
export async function invokeAdminUsers(body: { action: 'ping' | 'suspend' | 'restore' | 'delete'; userId?: string; reason?: string }): Promise<EdgeResult> {
  try {
    const { error } = await db().functions.invoke('admin-users', { body })
    if (!error) return { ok: true }
    const ctx = (error as { context?: unknown }).context
    if (ctx instanceof Response) {
      let message = `Edge Function returned HTTP ${ctx.status}.`
      try {
        const parsed = (await ctx.clone().json()) as { error?: string; message?: string }
        message = parsed.error || parsed.message || message
      } catch { /* non-JSON body */ }
      return { ok: false, unreachable: ctx.status === 404, message }
    }
    return { ok: false, unreachable: true, message: error.message || 'The admin-users Edge Function could not be reached.' }
  } catch (e) {
    return { ok: false, unreachable: true, message: errorMessage(e) }
  }
}
