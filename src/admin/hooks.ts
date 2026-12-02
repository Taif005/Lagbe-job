import { createContext, useContext, useEffect, useRef, useState, type DependencyList } from 'react'
import type { AdminPrefs } from './lib'
import type { AdminSection, Profile, SectionParams } from './types'

export type ToastType = 'success' | 'error' | 'info'

export type ConfirmOptions = {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  /** When set, the admin must type this exact text to enable the confirm button. */
  requireText?: string
  /** Show a free-text input (e.g. suspension reason); its value is returned. */
  inputLabel?: string
}

export type ConfirmResult = { confirmed: boolean; input: string }

export type AdminContextValue = {
  me: Profile
  myEmail: string | null
  prefs: AdminPrefs
  setPrefs: (next: AdminPrefs) => void
  navigate: (section: AdminSection, params?: SectionParams) => void
  openUser: (id: string) => void
  openJob: (id: string) => void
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

export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(id)
  }, [value, delay])
  return debounced
}

export type AsyncState<T> = {
  data: T | null
  loading: boolean
  error: unknown
  reload: () => void
}

/**
 * Run an async loader whenever deps change. Ignores results from stale
 * requests so fast filter changes never show out-of-date rows.
 */
export function useAsync<T>(loader: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [tick, setTick] = useState(0)
  const requestId = useRef(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  useEffect(() => {
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    loaderRef.current()
      .then((result) => { if (id === requestId.current) setData(result) })
      .catch((err: unknown) => { if (id === requestId.current) setError(err) })
      .finally(() => { if (id === requestId.current) setLoading(false) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  return { data, loading, error, reload: () => setTick((t) => t + 1) }
}
