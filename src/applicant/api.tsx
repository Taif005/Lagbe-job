import { db, safeUrl } from '../dashboard/lib'
import { Badge, type Tone } from '../dashboard/ui'
import type { ApplicantProfile, Company, MyInterview, PublicJob, ResumeRow } from './types'

/* ------------------------------------------------- statuses (applicant view)
 * Same database values as the recruiter/admin dashboards
 * (migrations 002 + 008; stage order in src/lib/pipeline.ts), with wording
 * written for job seekers.
 */
export const APPLICANT_STATUS: Record<string, { label: string; tone: Tone; explain: string }> = {
  submitted: { label: 'Applied', tone: 'neutral', explain: 'Your application was received. The recruiter has not started screening it yet.' },
  reviewed: { label: 'Screening', tone: 'amber', explain: 'The recruiter is reviewing your application.' },
  shortlisted: { label: 'Shortlisted', tone: 'olive', explain: 'Good news — the recruiter has shortlisted you for further consideration. This is not yet an interview or offer.' },
  interview: { label: 'Interview', tone: 'blue', explain: 'You are at the interview stage. Check the Interviews page for the time and details.' },
  offered: { label: 'Offer', tone: 'olive', explain: 'The recruiter has moved you to the offer stage. Watch your notifications and contact details for next steps from the company.' },
  hired: { label: 'Hired', tone: 'green', explain: 'Congratulations — the recruiter has marked you as hired for this role.' },
  rejected: { label: 'Not selected', tone: 'red', explain: 'The recruiter has decided not to move forward with this application.' },
}

export function ApplicantStatusBadge({ status }: { status: string | null | undefined }) {
  const m = APPLICANT_STATUS[status ?? '']
  return <Badge tone={m?.tone ?? 'neutral'}>{m?.label ?? status ?? 'Submitted'}</Badge>
}

/* ------------------------------------------------------------------- jobs */

const todayUtc = () => new Date().toISOString().slice(0, 10)

/** Mirrors the database rule: active and deadline not passed (UTC date). */
export function isJobOpen(job: Pick<PublicJob, 'status' | 'deadline'>): boolean {
  return job.status === 'active' && (!job.deadline || job.deadline.slice(0, 10) >= todayUtc())
}

export function closedReason(job: Pick<PublicJob, 'status' | 'deadline'>): string | null {
  if (job.status !== 'active') return 'This job is closed and no longer accepts applications.'
  if (job.deadline && job.deadline.slice(0, 10) < todayUtc()) return 'The application deadline has passed.'
  return null
}

/** Public company details (name, logo, website, description) for recruiters. */
export async function fetchCompanies(recruiterIds: string[]): Promise<Map<string, Company>> {
  const ids = [...new Set(recruiterIds)].slice(0, 100)
  if (!ids.length) return new Map()
  const { data, error } = await db().rpc('get_company_profiles', { p_ids: ids })
  if (error || !data) return new Map()
  return new Map((data as Company[]).map((c) => [c.id, c]))
}

export const JOB_COLUMNS = 'id, recruiter_id, title, company, description, location, salary_min, salary_max, deadline, status, created_at'

/* -------------------------------------------------------------- applying */

export type ApplyResult = { applicationId: string; status: string; appliedAt: string; alreadyApplied: boolean }

/**
 * Apply through the secure applicant_apply() database function.
 * Falls back to a guarded direct insert if migration 004 is not applied yet.
 */
export async function applyToJob(jobId: string, resumeId: string | null): Promise<ApplyResult> {
  const client = db()
  const { data, error } = await client.rpc('applicant_apply', { p_job_id: jobId, p_resume_id: resumeId })
  if (!error) {
    const row = (Array.isArray(data) ? data[0] : data) as { application_id: string; status: string; applied_at: string; already_applied: boolean }
    return { applicationId: row.application_id, status: row.status, appliedAt: row.applied_at, alreadyApplied: row.already_applied }
  }
  if (error.code !== 'PGRST202') throw error
  // Fallback (pre-004): check, then insert. The database guard still enforces job/identity rules.
  const { data: { user } } = await client.auth.getUser()
  if (!user) throw new Error('Please sign in again.')
  const { data: existing, error: exErr } = await client.from('applications').select('id, status, applied_at').eq('job_id', jobId).eq('employee_id', user.id).maybeSingle()
  if (exErr) throw exErr
  if (existing) return { applicationId: existing.id as string, status: existing.status as string, appliedAt: existing.applied_at as string, alreadyApplied: true }
  const { data: inserted, error: insErr } = await client.from('applications').insert({ job_id: jobId, employee_id: user.id, resume_id: resumeId, status: 'submitted' }).select('id, status, applied_at').single()
  if (insErr) throw insErr
  return { applicationId: inserted.id as string, status: inserted.status as string, appliedAt: inserted.applied_at as string, alreadyApplied: false }
}

/* ---------------------------------------------------------------- resumes */

export const MAX_RESUME_BYTES = 10 * 1024 * 1024

export const resumeLabel = (r: Pick<ResumeRow, 'file_name' | 'display_name'>) => r.display_name?.trim() || r.file_name

export function validateResumeFile(file: File | null | undefined): string | null {
  if (!file) return 'Choose a PDF file to upload.'
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return 'Please upload a PDF file.'
  if (file.size > MAX_RESUME_BYTES) return 'Your resume must be 10 MB or smaller.'
  if (file.size === 0) return 'This file is empty.'
  return null
}

/** Upload a PDF to the private bucket and record it. Removes the file again if the database insert fails. */
export async function uploadResume(file: File, userId: string): Promise<ResumeRow> {
  const problem = validateResumeFile(file)
  if (problem) throw new Error(problem)
  const client = db()
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120)
  const path = `${userId}/${Date.now()}-${safeName}`
  const { error: upErr } = await client.storage.from('resumes').upload(path, file, { contentType: 'application/pdf', upsert: false })
  if (upErr) throw new Error(`Upload failed: ${upErr.message}`)
  const { data, error } = await client.from('resumes')
    .insert({ employee_id: userId, file_name: file.name.slice(0, 200), storage_path: path })
    .select('*').single()
  if (error || !data) {
    await client.storage.from('resumes').remove([path])
    throw error ?? new Error('The resume could not be saved.')
  }
  return data as ResumeRow
}

/** Delete a resume that is not attached to any application (row first, then the file). */
export async function deleteResume(resume: ResumeRow, userId: string): Promise<void> {
  const client = db()
  const { count, error: linkErr } = await client.from('applications').select('id', { count: 'exact', head: true }).eq('employee_id', userId).eq('resume_id', resume.id)
  if (linkErr) throw linkErr
  if ((count ?? 0) > 0) throw new Error('This resume is attached to a submitted application, so it is kept for the recruiter. Upload a new resume instead.')
  const { error: rowErr } = await client.from('resumes').delete().eq('id', resume.id).eq('employee_id', userId)
  if (rowErr) throw rowErr
  const { error: fileErr } = await client.storage.from('resumes').remove([resume.storage_path])
  if (fileErr) console.warn('Resume record deleted but the file could not be removed:', fileErr.message)
}

/* ----------------------------------------------------- profile completion */

export type ChecklistItem = { key: string; label: string; done: boolean; section: 'profile' | 'resumes' }

export function profileChecklist(p: ApplicantProfile, resumeCount: number): ChecklistItem[] {
  const has = (v: string | null | undefined) => !!v && v.trim().length > 1
  return [
    { key: 'name', label: 'Add your full name', done: has(p.full_name), section: 'profile' },
    { key: 'headline', label: 'Add a professional headline', done: has(p.headline), section: 'profile' },
    { key: 'phone', label: 'Add a phone number', done: has(p.phone), section: 'profile' },
    { key: 'location', label: 'Add your location', done: has(p.location), section: 'profile' },
    { key: 'skills', label: 'List your skills', done: has(p.skills), section: 'profile' },
    { key: 'education', label: 'Complete your education', done: has(p.education), section: 'profile' },
    { key: 'experience', label: 'Describe your experience', done: has(p.experience), section: 'profile' },
    { key: 'resume', label: 'Upload a resume', done: resumeCount > 0, section: 'resumes' },
  ]
}

/* -------------------------------------------------------- recommendations
 * Transparent keyword matching (no AI): terms from the applicant's skills
 * and headline are matched against job titles and descriptions.
 */
const STOP = new Set(['and', 'the', 'for', 'with', 'from', 'that', 'this', 'have', 'has', 'are', 'was', 'were', 'you', 'your', 'our', 'work', 'job', 'years', 'year', 'team', 'good', 'skills', 'knowledge', 'experience', 'junior', 'senior'])

export function profileTerms(p: ApplicantProfile): string[] {
  const raw = [p.skills ?? '', p.headline ?? ''].join(',')
  const terms = raw.toLowerCase().split(/[,;\n/|]+|\s{2,}/).flatMap((chunk) => {
    const c = chunk.trim()
    if (!c) return []
    return c.split(/\s+/).length <= 3 ? [c, ...c.split(/\s+/)] : c.split(/\s+/)
  })
  return [...new Set(terms.map((t) => t.replace(/[^a-z0-9+#.\s-]/g, '').trim()).filter((t) => t.length >= 2 && !STOP.has(t)))].slice(0, 40)
}

export type Recommendation = { job: PublicJob; score: number; matched: string[] }

export function recommendJobs(p: ApplicantProfile, jobs: PublicJob[], exclude: Set<string>, limit = 6): Recommendation[] {
  const terms = profileTerms(p)
  if (!terms.length) return []
  const loc = (p.location ?? '').toLowerCase().split(/[,\s]+/).filter((w) => w.length > 2)
  const out: Recommendation[] = []
  for (const job of jobs) {
    if (exclude.has(job.id) || !isJobOpen(job)) continue
    const title = job.title.toLowerCase()
    const desc = job.description.toLowerCase()
    let score = 0
    const matched: string[] = []
    for (const t of terms) {
      const re = new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`)
      const inTitle = re.test(title)
      const inDesc = re.test(desc)
      if (inTitle || inDesc) { score += inTitle ? 3 : 1; matched.push(t) }
    }
    if (score > 0 && loc.some((w) => (job.location ?? '').toLowerCase().includes(w))) score += 1
    if (score > 0) out.push({ job, score, matched: matched.slice(0, 4) })
  }
  return out.sort((a, b) => b.score - a.score || b.job.created_at.localeCompare(a.job.created_at)).slice(0, limit)
}

/* ---------------------------------------------------------------- calendar */

const icsDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

function interviewWhere(iv: MyInterview): string {
  return iv.interview_mode === 'online' ? (safeUrl(iv.meeting_url) ?? 'Online') : (iv.location ?? '')
}

function endOf(iv: MyInterview): string {
  return iv.ends_at ?? new Date(new Date(iv.scheduled_at).getTime() + 30 * 60000).toISOString()
}

export function googleCalendarUrl(iv: MyInterview): string {
  const title = `Interview: ${iv.job?.title ?? 'Job'} at ${iv.job?.company ?? ''}`.trim()
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${icsDate(iv.scheduled_at)}/${icsDate(endOf(iv))}`,
    details: [iv.notes ?? '', iv.interview_mode === 'online' && iv.meeting_url ? `Meeting link: ${iv.meeting_url}` : ''].filter(Boolean).join('\n\n'),
    location: interviewWhere(iv),
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** Download a standard .ics file (works with Outlook, Apple Calendar, Google Calendar import). */
export function downloadIcs(iv: MyInterview): void {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => `\\${m}`)
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Job Lagbe//Interview//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${iv.id}@joblagbe`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(iv.scheduled_at)}`,
    `DTEND:${icsDate(endOf(iv))}`,
    `SUMMARY:${esc(`Interview: ${iv.job?.title ?? 'Job'} at ${iv.job?.company ?? ''}`)}`,
    `LOCATION:${esc(interviewWhere(iv))}`,
    `DESCRIPTION:${esc([iv.notes ?? '', iv.interview_mode === 'online' && iv.meeting_url ? `Meeting link: ${iv.meeting_url}` : ''].filter(Boolean).join('\n\n'))}`,
    'END:VEVENT', 'END:VCALENDAR',
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `interview-${(iv.job?.title ?? 'job').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
