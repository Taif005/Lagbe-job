import { createContext, useContext } from 'react'
import type { ConfirmOptions, ConfirmResult, ToastType } from '../dashboard/hooks'
import type { DashboardPrefs } from '../dashboard/lib'
import type { ApplicantParams, ApplicantProfile, ApplicantSection, MyApplication, PublicJob } from './types'

export type ApplicantContextValue = {
  me: ApplicantProfile
  myEmail: string | null
  prefs: DashboardPrefs
  setPrefs: (next: DashboardPrefs) => void
  navigate: (section: ApplicantSection, params?: ApplicantParams) => void
  openJob: (id: string) => void
  openApplication: (id: string) => void
  /** Open the apply dialog for a job. */
  startApply: (job: Pick<PublicJob, 'id' | 'title' | 'company'>) => void
  /** Job IDs the applicant has saved (from the database). */
  savedIds: Set<string>
  /** jobId → the applicant's application for it (from the database). */
  applied: Map<string, MyApplication>
  toggleSave: (jobId: string) => Promise<void>
  savingId: string | null
  refreshKey: number
  notifyChanged: () => void
  toast: (message: string, type?: ToastType) => void
  confirm: (options: ConfirmOptions) => Promise<ConfirmResult>
  ensureApplicant: () => Promise<void>
  refreshMe: () => Promise<void>
}

export const ApplicantContext = createContext<ApplicantContextValue | null>(null)

export function useApplicant(): ApplicantContextValue {
  const ctx = useContext(ApplicantContext)
  if (!ctx) throw new Error('useApplicant must be used inside the applicant layout.')
  return ctx
}
