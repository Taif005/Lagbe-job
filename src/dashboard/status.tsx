import { Badge, type Tone } from './ui'
import { PIPELINE_STATUSES, STAGE_LABEL } from '../lib/pipeline'

/* ---------------------------------------------------- application statuses
 * Must match the CHECK constraint (migrations 002 + 008). Stage names and
 * permitted moves live in src/lib/pipeline.ts so every dashboard agrees.
 */
export { allowedTargets, canTransition, isDecisionMove, PIPELINE_STAGES, STAGE_LABEL } from '../lib/pipeline'

export const APP_STATUSES = PIPELINE_STATUSES
export type AppStatus = (typeof APP_STATUSES)[number]

export const APP_STATUS_META: Record<AppStatus, { label: string; tone: Tone }> = {
  submitted: { label: STAGE_LABEL.submitted, tone: 'amber' },
  reviewed: { label: STAGE_LABEL.reviewed, tone: 'neutral' },
  shortlisted: { label: STAGE_LABEL.shortlisted, tone: 'olive' },
  interview: { label: STAGE_LABEL.interview, tone: 'blue' },
  offered: { label: STAGE_LABEL.offered, tone: 'olive' },
  hired: { label: STAGE_LABEL.hired, tone: 'green' },
  rejected: { label: STAGE_LABEL.rejected, tone: 'red' },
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

