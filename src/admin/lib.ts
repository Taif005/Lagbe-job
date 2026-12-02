import { db, errorMessage, loadPrefs as loadPrefsFor, savePrefs as savePrefsFor, type DashboardPrefs } from '../dashboard/lib'
import type { AuthInfo } from './types'

export * from '../dashboard/lib'
/** Fetch auth emails for a list of profile ids (admin-only RPC). Returns an empty map on failure. */
export async function fetchAuthInfo(ids: string[]): Promise<Map<string, AuthInfo>> {
  const unique = [...new Set(ids)].slice(0, 200)
  if (unique.length === 0) return new Map()
  const { data, error } = await db().rpc('admin_get_user_emails', { p_ids: unique })
  if (error || !data) return new Map()
  return new Map((data as AuthInfo[]).map((row) => [row.id, row]))
}

const PREFS_KEY = 'joblagbe.admin.prefs'
export type AdminPrefs = DashboardPrefs
export const loadPrefs = (): AdminPrefs => loadPrefsFor(PREFS_KEY)
export const savePrefs = (prefs: AdminPrefs): void => savePrefsFor(PREFS_KEY, prefs)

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
