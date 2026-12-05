import { useState } from 'react'
import { CalendarClock, Download, Eye, FileText, FileX, History, Info } from 'lucide-react'
import { useAsync } from '../dashboard/hooks'
import { db, errorMessage, formatDate, formatDateTime, one, openResumeFile } from '../dashboard/lib'
import { DetailGrid, Drawer, ErrorBox } from '../dashboard/ui'
import { useApplicant } from './context'
import { ApplicantStatusBadge, APPLICANT_STATUS, resumeLabel } from './api'
import { InterviewCard } from './InterviewCard'
import { ApplicationProgress } from './ApplicationProgress'
import type { MyInterview, ResumeRow } from './types'

type Detail = {
  id: string
  status: string
  applied_at: string
  resume_id: string | null
  job: { id: string; title: string; company: string; location: string | null } | null
  resume: ResumeRow | null
  interviews: MyInterview[]
  history: { event_type: string; from_status: string | null; to_status: string | null; created_at: string }[] | null
}

const EVENT_LABEL: Record<string, string> = {
  submitted: 'Application submitted',
  interview_scheduled: 'Interview scheduled',
  interview_rescheduled: 'Interview rescheduled',
  interview_cancelled: 'Interview cancelled',
  interview_completed: 'Interview completed',
  interview_no_show: 'Interview marked as missed',
}

async function load(id: string, me: string): Promise<Detail> {
  const client = db()
  const { data, error } = await client
    .from('applications')
    .select('id, status, applied_at, resume_id, job:jobs(id, title, company, location), resume:resumes(*)')
    .eq('id', id).eq('employee_id', me).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Application not found.')
  const job = one(data.job as unknown as Detail['job'] | Detail['job'][])
  const [ivs, hist] = await Promise.all([
    client.from('interviews').select('id, application_id, scheduled_at, ends_at, status, interview_mode, meeting_url, location, notes, timezone, cancel_reason').eq('application_id', id).order('scheduled_at', { ascending: false }),
    client.rpc('applicant_application_history', { p_application_id: id }),
  ])
  return {
    id: data.id as string,
    status: data.status as string,
    applied_at: data.applied_at as string,
    resume_id: data.resume_id as string | null,
    job,
    resume: one(data.resume as unknown as ResumeRow | ResumeRow[] | null),
    interviews: ivs.error ? [] : ((ivs.data ?? []) as Omit<MyInterview, 'job'>[]).map((i) => ({ ...i, job: job ? { id: job.id, title: job.title, company: job.company } : null })),
    history: hist.error ? null : (hist.data ?? []) as Detail['history'],
  }
}

export function ApplicationDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const a = useApplicant()
  const { data, loading, error, reload } = useAsync(() => load(id, a.me.id), [id, a.refreshKey])
  const [busy, setBusy] = useState(false)
  const status = data ? APPLICANT_STATUS[data.status] : undefined
  const changes = (data?.history ?? []).filter((h) => h.event_type !== 'submitted')
  const reached = ['submitted', ...(data?.history ?? []).flatMap((h) => [h.from_status, h.to_status]).filter((s): s is string => !!s)]
  const latest = changes.length ? changes[changes.length - 1] : null
  const upcoming = (data?.interviews ?? []).filter((iv) => iv.status === 'scheduled' && iv.scheduled_at >= new Date().toISOString())

  const openResume = async (download: boolean) => {
    if (!data?.resume) return
    setBusy(true)
    try { await openResumeFile(data.resume, { download }) } catch (e) { a.toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }

  return (
    <Drawer open onClose={onClose} title={data?.job?.title ?? 'Application'} subtitle={data && <span className="adm-inline-badges"><ApplicantStatusBadge status={data.status} /> <span>{data.job?.company}</span></span>}>
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /></div>}
      {data && (
        <>
          <div className={`adm-status-explain adm-status-${data.status}`}>
            <Info size={16} />
            <div><strong>{status?.label ?? data.status}</strong><span>{status?.explain ?? 'This is the status saved by the recruiter.'}</span></div>
          </div>

          <ApplicationProgress status={data.status} reached={reached} />
          <p className="adm-muted adm-small">
            {latest ? `Latest update: ${latest.event_type === 'status_changed' ? `moved to ${APPLICANT_STATUS[latest.to_status ?? '']?.label ?? latest.to_status}` : (EVENT_LABEL[latest.event_type] ?? latest.event_type).toLowerCase()} on ${formatDateTime(latest.created_at)}.` : `No updates since you applied on ${formatDate(data.applied_at)}.`}
            {upcoming.length > 0 && ' You have an upcoming interview — see below.'}
          </p>

          <DetailGrid items={[
            ['Job', data.job ? <button type="button" className="adm-link" onClick={() => a.openJob(data.job!.id)}>{data.job.title}</button> : 'No longer available'],
            ['Company', data.job?.company],
            ['Location', data.job?.location],
            ['Applied', formatDateTime(data.applied_at)],
          ]} />

          <h3 className="adm-h3"><FileText size={15} /> Resume sent with this application</h3>
          {data.resume ? (
            <div className="adm-resume-card">
              <FileText size={20} aria-hidden="true" />
              <div><strong className="adm-ellipsis">{resumeLabel(data.resume)}</strong><span className="adm-muted adm-small">Uploaded {formatDate(data.resume.created_at)}</span></div>
              <div className="adm-resume-actions">
                <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => void openResume(false)}><Eye size={13} /> View</button>
                <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => void openResume(true)}><Download size={13} /> Download</button>
              </div>
            </div>
          ) : (
            <div className="adm-callout"><FileX size={16} /><span>{data.resume_id ? 'The attached resume is no longer available.' : 'No resume was attached to this application.'}</span></div>
          )}

          <h3 className="adm-h3"><CalendarClock size={15} /> Interviews</h3>
          {data.interviews.length === 0 ? <p className="adm-muted adm-small">No interview has been scheduled for this application.</p> : (
            <div className="adm-iv-cards">{data.interviews.map((iv) => <InterviewCard key={iv.id} iv={iv} />)}</div>
          )}

          <h3 className="adm-h3"><History size={15} /> Updates</h3>
          {data.history === null ? (
            <p className="adm-muted adm-small">Detailed history is not available yet. Your current status above is always up to date.</p>
          ) : changes.length === 0 ? (
            <p className="adm-muted adm-small">The recruiter has not updated this application yet.</p>
          ) : (
            <ol className="adm-timeline">
              <li><span className="adm-timeline-dot" /><div><strong>Application submitted</strong><span>{formatDateTime(data.applied_at)}</span></div></li>
              {changes.map((h, i) => (
                <li key={i}>
                  <span className="adm-timeline-dot" />
                  <div>
                    <strong>{h.event_type === 'status_changed' ? `Status: ${APPLICANT_STATUS[h.to_status ?? '']?.label ?? h.to_status}` : EVENT_LABEL[h.event_type] ?? h.event_type}</strong>
                    <span>{formatDateTime(h.created_at)}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="adm-muted adm-small">Only the recruiter can change an application's status.</p>
        </>
      )}
    </Drawer>
  )
}
