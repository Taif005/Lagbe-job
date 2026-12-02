import { createContext, useContext } from 'react'
import type { ConfirmOptions, ConfirmResult, ToastType } from '../dashboard/hooks'
import type { AdminPrefs } from './lib'
import type { AdminSection, Profile, SectionParams } from './types'

export type AdminContextValue = {
  me: Profile
  myEmail: string | null
  prefs: AdminPrefs
  setPrefs: (next: AdminPrefs) => void
  navigate: (section: AdminSection, params?: SectionParams) => void
  openUser: (id: string) => void
  openJob: (id: string) => void
  openApplication: (id: string) => void
  /** Increments after any mutation so lists refetch. */
  refreshKey: number
  notifyChanged: () => void
  toast: (message: string, type?: ToastType) => void
  confirm: (options: ConfirmOptions) => Promise<ConfirmResult>
  /** Re-verifies the session and admin role against the database. Throws if no longer an admin. */
  ensureAdmin: () => Promise<void>
  refreshMe: () => Promise<void>
}

export const AdminContext = createContext<AdminContextValue | null>(null)

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext)
  if (!ctx) throw new Error('useAdmin must be used inside the admin layout.')
  return ctx
}


export { useAsync, useDebounced } from '../dashboard/hooks'
export type { AsyncState, ConfirmOptions, ConfirmResult, ToastType } from '../dashboard/hooks'
