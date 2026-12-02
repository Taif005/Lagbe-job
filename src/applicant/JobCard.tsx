import type { ReactNode } from 'react'
import { Bookmark, BookmarkCheck, CalendarClock, MapPin, Wallet } from 'lucide-react'
import { formatDate, formatSalary, relativeTime } from '../dashboard/lib'
import { Avatar } from '../dashboard/ui'
import { useApplicant } from './context'
import { ApplicantStatusBadge, closedReason, isJobOpen } from './api'
import type { Company, PublicJob } from './types'

/** Compact job row used on Browse, Saved and Overview. */
export function JobCard({ job, company, extra }: { job: PublicJob; company?: Company | null; extra?: ReactNode }) {
  const a = useApplicant()
  const mine = a.applied.get(job.id)
  const saved = a.savedIds.has(job.id)
  const open = isJobOpen(job)
  const preview = job.description.replace(/\s+/g, ' ').trim()
  return (
    <article className="adm-job-card">
      <Avatar name={company?.company_name || job.company} url={company?.company_logo_url} size={40} />
      <div className="adm-job-main">
        <button type="button" className="adm-job-title" onClick={() => a.openJob(job.id)}>{job.title}</button>
        <span className="adm-job-company">{job.company}</span>
        <span className="adm-job-meta">
          {job.location && <span><MapPin size={12} /> {job.location}</span>}
          {(job.salary_min !== null || job.salary_max !== null) && <span><Wallet size={12} /> {formatSalary(job.salary_min, job.salary_max)}</span>}
          {job.deadline && <span><CalendarClock size={12} /> Apply by {formatDate(job.deadline)}</span>}
          <span>Posted {relativeTime(job.created_at)}</span>
        </span>
        <p className="adm-job-preview-text">{preview.length > 170 ? `${preview.slice(0, 170)}…` : preview}</p>
        {extra}
      </div>
      <div className="adm-job-actions">
        <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" aria-pressed={saved} aria-label={saved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`} title={saved ? 'Saved' : 'Save job'} disabled={a.savingId === job.id} onClick={() => void a.toggleSave(job.id)}>
          {saved ? <BookmarkCheck size={17} className="adm-saved-icon" /> : <Bookmark size={17} />}
        </button>
        {mine ? (
          <button type="button" className="adm-btn adm-btn-sm" onClick={() => a.openApplication(mine.id)} title="View your application"><ApplicantStatusBadge status={mine.status} /></button>
        ) : open ? (
          <button type="button" className="adm-btn adm-btn-sm adm-btn-primary" onClick={() => a.startApply(job)}>Apply</button>
        ) : (
          <span className="adm-badge adm-badge-neutral" title={closedReason(job) ?? ''}>Closed</span>
        )}
      </div>
    </article>
  )
}
