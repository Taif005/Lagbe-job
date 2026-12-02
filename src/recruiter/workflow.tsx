import { db } from '../dashboard/lib'
import type { AppStatus } from '../dashboard/status'

export * from '../dashboard/status'

/* ------------------------------------------------------------------- RPCs */

type PgError = { code?: string; message?: string }

export const isOverlapError = (e: unknown) => (e as PgError | null)?.code === 'JL409'

export async function setApplicationStatus(applicationId: string, status: AppStatus, note?: string): Promise<void> {
  const { error } = await db().rpc('recruiter_set_application_status', { p_application_id: applicationId, p_status: status, p_note: note || null })
  if (error) throw error
}

export type InterviewInput = {
  startsAt: string
  endsAt: string
  mode: 'online' | 'in_person'
  meetingUrl: string
  location: string
  notes: string
  timezone: string
  allowOverlap: boolean
}

export async function scheduleInterview(applicationId: string, input: InterviewInput): Promise<string> {
  const { data, error } = await db().rpc('recruiter_schedule_interview', {
    p_application_id: applicationId,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_mode: input.mode,
    p_meeting_url: input.meetingUrl || null,
    p_location: input.location || null,
    p_notes: input.notes || null,
    p_timezone: input.timezone,
    p_allow_overlap: input.allowOverlap,
  })
  if (error) throw error
  return data as string
}

export async function rescheduleInterview(interviewId: string, input: InterviewInput): Promise<void> {
  const { error } = await db().rpc('recruiter_reschedule_interview', {
    p_interview_id: interviewId,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_mode: input.mode,
    p_meeting_url: input.meetingUrl || null,
    p_location: input.location || null,
    p_notes: input.notes || null,
    p_timezone: input.timezone,
    p_allow_overlap: input.allowOverlap,
  })
  if (error) throw error
}

export async function setInterviewStatus(interviewId: string, status: 'completed' | 'cancelled' | 'no_show', reason?: string): Promise<void> {
  const { error } = await db().rpc('recruiter_set_interview_status', { p_interview_id: interviewId, p_status: status, p_reason: reason || null })
  if (error) throw error
}

/* -------------------------------------------------------- job validation */

export type JobFormValues = {
  title: string
  company: string
  description: string
  location: string
  salaryMin: string
  salaryMax: string
  deadline: string
  status: 'draft' | 'active' | 'closed'
}

export type JobPayload = {
  title: string
  company: string
  description: string
  location: string | null
  salary_min: number | null
  salary_max: number | null
  deadline: string | null
  status: 'draft' | 'active' | 'closed'
}

/** Returns field errors (empty object when valid) and the cleaned payload. */
export function validateJob(v: JobFormValues, opts: { isNew: boolean; originalDeadline?: string | null }): { errors: Partial<Record<keyof JobFormValues, string>>; payload: JobPayload | null } {
  const errors: Partial<Record<keyof JobFormValues, string>> = {}
  const title = v.title.trim()
  const company = v.company.trim()
  const description = v.description.trim()
  const location = v.location.trim()
  if (title.length < 3) errors.title = 'Enter a job title (at least 3 characters).'
  else if (title.length > 150) errors.title = 'Keep the title under 150 characters.'
  if (company.length < 2) errors.company = 'Enter the company name.'
  else if (company.length > 150) errors.company = 'Keep the company name under 150 characters.'
  if (description.length < 30) errors.description = 'Describe the role in at least 30 characters.'
  else if (description.length > 20000) errors.description = 'The description is too long (max 20,000 characters).'
  if (location.length > 150) errors.location = 'Keep the location under 150 characters.'

  const parse = (s: string) => (s.trim() === '' ? null : Number(s))
  const min = parse(v.salaryMin)
  const max = parse(v.salaryMax)
  const badNum = (n: number | null) => n !== null && (!Number.isFinite(n) || n < 0 || n > 1_000_000_000)
  if (badNum(min)) errors.salaryMin = 'Enter a valid non-negative amount.'
  if (badNum(max)) errors.salaryMax = 'Enter a valid non-negative amount.'
  if (!errors.salaryMin && !errors.salaryMax && min !== null && max !== null && max < min) errors.salaryMax = 'Maximum must be greater than or equal to minimum.'

  let deadline: string | null = null
  if (v.deadline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.deadline) || Number.isNaN(new Date(`${v.deadline}T00:00:00`).getTime())) {
      errors.deadline = 'Enter a valid date.'
    } else {
      deadline = v.deadline
      const today = new Date(); today.setHours(0, 0, 0, 0)
      const past = new Date(`${v.deadline}T00:00:00`) < today
      const unchanged = !opts.isNew && opts.originalDeadline?.slice(0, 10) === v.deadline
      if (past && v.status === 'active' && !unchanged) errors.deadline = 'An active job needs a deadline today or later.'
      else if (past && v.status === 'active' && unchanged) errors.deadline = 'This deadline has passed. Choose a new date or close the job.'
    }
  }
  if (!['draft', 'active', 'closed'].includes(v.status)) errors.status = 'Choose a valid status.'
  if (opts.isNew && v.status === 'closed') errors.status = 'New jobs can be saved as draft or published.'

  if (Object.keys(errors).length) return { errors, payload: null }
  return {
    errors,
    payload: { title, company, description, location: location || null, salary_min: min, salary_max: max, deadline, status: v.status },
  }
}
