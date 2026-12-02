import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
/** PostgREST returns an embedded count as [{ count: n }]. */
export type CountEmbed = { count: number }[] | null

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
  if (e.code === 'PGRST202' || e.code === '42883') return 'A required database function is missing. Apply the SQL migrations in the supabase/migrations folder (see the setup guide).'
  if (e.code === '42703') return `A required database column is missing. Apply the SQL migrations in the supabase/migrations folder (see the setup guide). (${e.message ?? ''})`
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

/**
 * Open (or download) a private resume through a 60-second signed URL.
 * The `resumes` row must be readable under RLS AND the storage object must be
 * authorized by a Storage policy, otherwise Supabase refuses the URL.
 */
export async function openResumeFile(resume: { id: string }, options: { download?: boolean } = {}): Promise<void> {
  const client = db()
  const { data: row, error } = await client
    .from('resumes').select('id, storage_path, file_name').eq('id', resume.id).maybeSingle()
  if (error) throw error
  if (!row) throw new Error('Resume not found, or you are not authorized to view it.')
  const { data, error: urlError } = await client.storage
    .from('resumes')
    .createSignedUrl(row.storage_path as string, 60, options.download ? { download: (row.file_name as string) || true } : undefined)
  if (urlError) throw new Error(`Storage refused access to this file: ${urlError.message}`)
  if (options.download) {
    const a = document.createElement('a')
    a.href = data.signedUrl
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } else {
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }
}

/** Generic page-size / sidebar preferences stored per dashboard in localStorage. */
export type DashboardPrefs = { pageSize: number; sidebarCollapsed: boolean }
export const defaultPrefs: DashboardPrefs = { pageSize: 20, sidebarCollapsed: false }

export function loadPrefs(key: string): DashboardPrefs {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return defaultPrefs
    const parsed = JSON.parse(raw) as Partial<DashboardPrefs>
    return {
      pageSize: [10, 20, 50].includes(Number(parsed.pageSize)) ? Number(parsed.pageSize) : defaultPrefs.pageSize,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
    }
  } catch {
    return defaultPrefs
  }
}

export function savePrefs(key: string, prefs: DashboardPrefs): void {
  try { localStorage.setItem(key, JSON.stringify(prefs)) } catch { /* storage unavailable */ }
}
