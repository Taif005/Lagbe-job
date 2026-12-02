import { createContext, useContext } from 'react'
import type { ConfirmOptions, ConfirmResult, ToastType } from '../dashboard/hooks'
import type { DashboardPrefs } from '../dashboard/lib'
import type { InterviewTarget, RecruiterParams, RecruiterProfile, RecruiterSection } from './types'

export type RecruiterContextValue = {
  me: RecruiterProfile
  myEmail: string | null
  prefs: DashboardPrefs
  setPrefs: (next: DashboardPrefs) => void
  navigate: (section: RecruiterSection, params?: RecruiterParams) => void
  /** Open the application detail drawer. */
  openApplication: (id: string) => void
  /** Open the job preview drawer. */
  openJob: (id: string) => void
  /** Open the schedule / reschedule interview dialog. */
  openInterviewForm: (target: InterviewTarget | null) => void
  refreshKey: number
  notifyChanged: () => void
  toast: (message: string, type?: ToastType) => void
  confirm: (options: ConfirmOptions) => Promise<ConfirmResult>
  /** Re-verify the session + recruiter role before a sensitive action. */
  ensureRecruiter: () => Promise<void>
  refreshMe: () => Promise<void>
}

export const RecruiterContext = createContext<RecruiterContextValue | null>(null)

export function useRecruiter(): RecruiterContextValue {
  const ctx = useContext(RecruiterContext)
  if (!ctx) throw new Error('useRecruiter must be used inside the recruiter layout.')
  return ctx
}
