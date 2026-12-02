import { Bookmark, BookmarkCheck, Building2, CalendarClock, ExternalLink, MapPin, Send, Wallet } from 'lucide-react'
import { useAsync } from '../dashboard/hooks'
import { db, formatDate, formatSalary, relativeTime, safeUrl } from '../dashboard/lib'
import { Avatar, DetailGrid, Drawer, ErrorBox, LongText } from '../dashboard/ui'
import { useApplicant } from './context'
import { ApplicantStatusBadge, APPLICANT_STATUS, closedReason, fetchCompanies, isJobOpen, JOB_COLUMNS } from './api'
import type { PublicJob } from './types'

async function loadJob(id: string) {
  const { data, error } = await db().from('jobs').select(JOB_COLUMNS).eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This job is no longer available. It may have been closed or removed by the recruiter.')
  const job = data as PublicJob
  const companies = await fetchCompanies([job.recruiter_id])
  return { job, company: companies.get(job.recruiter_id) ?? null }
}

export function JobDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const a = useApplicant()
  const { data, loading, error, reload } = useAsync(() => loadJob(id), [id])
  const job = data?.job
  const company = data?.company
  const mine = job ? a.applied.get(job.id) : undefined
  const saved = job ? a.savedIds.has(job.id) : false
  const closed = job ? closedReason(job) : null
  const site = safeUrl(company?.company_website)

  return (
    <Drawer open onClose={onClose} title={job?.title ?? 'Job details'} subtitle={job && <span>{job.company}</span>}
      footer={job && (
        <div className="adm-btn-row adm-btn-row-tight">
          {mine ? (
            <button type="button" className="adm-btn adm-btn-primary" onClick={() => a.openApplication(mine.id)}>View my application</button>
          ) : isJobOpen(job) ? (
            <button type="button" className="adm-btn adm-btn-primary" onClick={() => a.startApply(job)}><Send size={14} /> Apply now</button>
          ) : null}
          <button type="button" className="adm-btn" disabled={a.savingId === job.id} onClick={() => void a.toggleSave(job.id)} aria-pressed={saved}>
            {saved ? <><BookmarkCheck size={14} /> Saved</> : <><Bookmark size={14} /> Save job</>}
          </button>
          <button type="button" className="adm-btn adm-btn-ghost" onClick={onClose}>Back to jobs</button>
        </div>
      )}
    >
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /><span className="adm-skel" /></div>}
      {job && (
        <>
          <div className="adm-profile-head">
            <Avatar name={company?.company_name || job.company} url={company?.company_logo_url} size={52} />
            <div>
              <strong>{job.title}</strong>
              <span>{job.company}</span>
              <span className="adm-muted adm-small">Posted {relativeTime(job.created_at)}</span>
            </div>
          </div>
          {mine && (
            <div className="adm-callout"><Send size={16} /><span>You applied on {formatDate(mine.applied_at)}. Status: <ApplicantStatusBadge status={mine.status} /> — {APPLICANT_STATUS[mine.status]?.explain ?? ''}</span></div>
          )}
          {closed && !mine && <div className="adm-callout adm-callout-red"><CalendarClock size={16} /><span>{closed}</span></div>}
          <DetailGrid items={[
            ['Location', job.location ? <><MapPin size={12} className="adm-inline-icon" />{job.location}</> : 'Not specified'],
            ['Salary', job.salary_min !== null || job.salary_max !== null ? <><Wallet size={12} className="adm-inline-icon" />{formatSalary(job.salary_min, job.salary_max)}</> : 'Not specified'],
            ['Apply by', job.deadline ? formatDate(job.deadline) : 'No deadline given'],
            ['Posted', formatDate(job.created_at)],
          ]} />
          <h3 className="adm-h3">Job description</h3>
          <LongText value={job.description} />
          <h3 className="adm-h3"><Building2 size={15} /> About the company</h3>
          {company ? (
            <>
              <p className="adm-small">{company.company_name || job.company}{company.company_location ? ` · ${company.company_location}` : ''}</p>
              {company.company_description ? <LongText value={company.company_description} /> : <p className="adm-muted adm-small">The recruiter has not added a company description.</p>}
              {site && <a className="adm-link adm-small" href={site} target="_blank" rel="noopener noreferrer nofollow">Company website <ExternalLink size={11} /></a>}
            </>
          ) : <p className="adm-muted adm-small">Company details are not available.</p>}
          <p className="adm-muted adm-small">How to apply: use the Apply button. Your selected resume is attached to the application and the recruiter will see it with your profile.</p>
        </>
      )}
    </Drawer>
  )
}
