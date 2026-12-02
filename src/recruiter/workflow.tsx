import { Badge, type Tone } from '../dashboard/ui'
import { db } from '../dashboard/lib'

/* ---------------------------------------------------- application statuses
 * Must match the CHECK constraint created by
 * supabase/migrations/20261203_002_recruiter_workflow.sql
 */
export const APP_STATUSES = ['submitted', 'reviewed', 'shortlisted', 'interview', 'hired', 'rejected'] as const
export type AppStatus = (typeof APP_STATUSES)[number]

export const APP_STATUS_META: Record<AppStatus, { label: string; tone: Tone }> = {
  submitted: { label: 'New', tone: 'amber' },
  reviewed: { label: 'Reviewed', tone: 'neutral' },
  shortlisted: { label: 'Shortlisted', tone: 'olive' },
  interview: { label: 'Interview', tone: 'blue' },
  hired: { label: 'Hired', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
}

export function appStatusLabel(status: string | null | undefined): string {
  return APP_STATUS_META[(status ?? '') as AppStatus]?.label ?? (status || 'Unknown')
}

export function ApplicationStatusBadge({ status }: { status: string | null | undefined }) {
  const meta = APP_STATUS_META[(status ?? '') as AppStatus]
  return <Badge tone={meta?.tone ?? 'neutral'}>{meta?.label ?? status ?? 'Unknown'}</Badge>
}

export const INTERVIEW_STATUS_META: Record<string, { label: string; tone: Tone }> = {
  scheduled: { label: 'Scheduled', tone: 'blue' },
  completed: { label: 'Completed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
  no_show: { label: 'No-show', tone: 'amber' },
}

export function InterviewStatusBadge({ status }: { status: string | null | undefined }) {
  const meta = INTERVIEW_STATUS_META[status ?? '']
  return <Badge tone={meta?.tone ?? 'neutral'}>{meta?.label ?? status ?? 'Unknown'}</Badge>
}

/* ------------------------------------------------------------- timezones */

export const LOCAL_TZ = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' }
})()

/** Format an instant in the viewer's timezone, with the zone name shown. */
export function formatInterviewTime(startIso: string, endIso?: string | null): string {
  const start = new Date(startIso)
  const date = start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const t = (d: Date) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  const tz = start.toLocaleTimeString(undefined, { timeZoneName: 'short' }).split(' ').pop()
  return `${date}, ${t(start)}${endIso ? `–${t(new Date(endIso))}` : ''} ${tz ?? ''}`.trim()
}

/** Same instant shown in the timezone the recruiter used when scheduling. */
export function formatInZone(iso: string, tz: string | null): string | null {
  if (!tz || tz === LOCAL_TZ) return null
  try {
    return new Date(iso).toLocaleString(undefined, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ` (${tz})`
  } catch {
    return null
  }
}

/** yyyy-mm-dd and HH:mm in the viewer's local time, for form inputs. */
export function toLocalInputs(iso: string): { date: string; time: string } {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }
}

/** Local date + time inputs → absolute ISO instant (interpreted in the viewer's timezone). */
export function fromLocalInputs(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null
  const d = new Date(`${date}T${time}:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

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
