import { useState } from 'react'
import { CalendarClock, Download, Eye, FileText, FileX, History, MapPin, Video } from 'lucide-react'
import { useAdmin, useAsync } from './hooks'
import { db, errorMessage, formatDate, formatDateTime, isMissingMigration, one, openResumeFile, safeUrl } from './lib'
import { DetailGrid, Drawer, ErrorBox } from '../dashboard/ui'
import {
  APP_STATUSES, APP_STATUS_META, appStatusLabel, ApplicationStatusBadge, formatInterviewTime, formatInZone, InterviewStatusBadge,
} from '../dashboard/status'
import type { InterviewRecord } from './InterviewReschedule'

type Detail = {
  id: string
  status: string
  applied_at: string
  resume_id: string | null
  job: { id: string; title: string; company: string; recruiter: { id: string; full_name: string | null; company_name: string | null } | null } | null
  applicant: { id: string; full_name: string | null; headline: string | null; location: string | null } | null
  resume: { id: string; file_name: string; created_at: string } | null
  interviews: InterviewRecord[]
  events: { id: number; event_type: string; from_status: string | null; to_status: string | null; note: string | null; created_at: string }[] | null
  eventsError: unknown
}

async function load(id: string): Promise<Detail> {
  const client = db()
  const { data, error } = await client
    .from('applications')
    .select('id, status, applied_at, resume_id, job:jobs(id, title, company, recruiter:profiles!jobs_recruiter_id_fkey(id, full_name, company_name)), applicant:profiles(id, full_name, headline, location), resume:resumes(id, file_name, created_at)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Application not found.')
  const [ivs, events] = await Promise.all([
    client.from('interviews').select('*').eq('application_id', id).order('scheduled_at', { ascending: false }),
    client.from('application_events').select('id, event_type, from_status, to_status, note, created_at').eq('application_id', id).order('created_at'),
  ])
  if (ivs.error) throw ivs.error
  const job = one(data.job as unknown as Detail['job'] | Detail['job'][])
  return {
    id: data.id as string,
    status: data.status as string,
    applied_at: data.applied_at as string,
    resume_id: data.resume_id as string | null,
    job: job ? { ...job, recruiter: one(job.recruiter as unknown as NonNullable<Detail['job']>['recruiter'] | NonNullable<Detail['job']>['recruiter'][]) } : null,
    applicant: one(data.applicant as unknown as Detail['applicant'] | Detail['applicant'][]),
    resume: one(data.resume as unknown as Detail['resume'] | Detail['resume'][]),
    interviews: (ivs.data ?? []) as InterviewRecord[],
    events: events.error ? null : (events.data ?? []) as Detail['events'],
    eventsError: events.error,
  }
}

const EVENT_LABEL: Record<string, string> = {
  submitted: 'Application received',
  interview_scheduled: 'Interview scheduled',
  interview_rescheduled: 'Interview rescheduled',
  interview_cancelled: 'Interview cancelled',
  interview_completed: 'Interview completed',
  interview_no_show: 'Applicant did not attend',
  note: 'Note',
}

/** Statuses an admin may set by hand (the interview stage comes from scheduling). */
const SETTABLE = APP_STATUSES.filter((s) => s !== 'interview')

export function ApplicationDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const admin = useAdmin()
  const { data, loading, error, reload } = useAsync(() => load(id), [id, admin.refreshKey])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [resumeBusy, setResumeBusy] = useState(false)

  const applyStatus = async () => {
    if (!data || !draft || draft === data.status) return
    const name = data.applicant?.full_name || 'the applicant'
    const { confirmed, input } = await admin.confirm({
      title: 'Change application status',
      message: `Change this application from “${appStatusLabel(data.status)}” to “${appStatusLabel(draft)}”? This overrides the recruiter's decision for this one application only. ${['shortlisted', 'hired', 'rejected'].includes(draft) ? `${name} will receive an in-app notification.` : ''}`,
      confirmLabel: 'Change status',
      danger: draft === 'rejected',
      inputLabel: 'Reason (recorded in the history and audit log)',
      inputRequired: true,
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const { error: e } = await db().rpc('admin_set_application_status', { p_application_id: data.id, p_status: draft, p_note: input })
      if (e) throw e
      setDraft('')
      admin.toast(`Status changed to ${appStatusLabel(draft)}.`, 'success')
      admin.notifyChanged()
    } catch (e) {
      admin.toast(`Could not change status: ${errorMessage(e)}`, 'error')
    } finally { setBusy(false) }
  }

  const viewResume = async (download: boolean) => {
    if (!data?.resume) return
    setResumeBusy(true)
    try { await openResumeFile(data.resume, { download }) } catch (e) { admin.toast(errorMessage(e), 'error') } finally { setResumeBusy(false) }
  }

  return (
    <Drawer open onClose={onClose} title="Application" subtitle={data && <span className="adm-inline-badges"><ApplicationStatusBadge status={data.status} /> <code className="adm-code">{data.id.slice(0, 8)}</code></span>}>
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /></div>}
      {data && (
        <>
          <DetailGrid items={[
            ['Applicant', data.applicant ? <button type="button" className="adm-link" onClick={() => admin.openUser(data.applicant!.id)}>{data.applicant.full_name || 'Applicant'}</button> : 'Unavailable'],
            ['Applied', formatDateTime(data.applied_at)],
            ['Job', data.job ? <button type="button" className="adm-link" onClick={() => admin.openJob(data.job!.id)}>{data.job.title}</button> : 'Unavailable'],
            ['Company', data.job?.company],
            ['Recruiter', data.job?.recruiter ? <button type="button" className="adm-link" onClick={() => admin.openUser(data.job!.recruiter!.id)}>{data.job.recruiter.full_name || data.job.recruiter.company_name || 'Recruiter'}</button> : null],
            ['Application ID', <code className="adm-code">{data.id}</code>],
          ]} />

          <h3 className="adm-h3"><FileText size={15} /> Resume</h3>
          {data.resume ? (
            <div className="adm-resume-card">
              <FileText size={20} aria-hidden="true" />
              <div><strong className="adm-ellipsis">{data.resume.file_name}</strong><span className="adm-muted adm-small">Uploaded {formatDate(data.resume.created_at)}</span></div>
              <div className="adm-resume-actions">
                <button type="button" className="adm-btn adm-btn-sm" disabled={resumeBusy} onClick={() => void viewResume(false)}><Eye size={13} /> View</button>
                <button type="button" className="adm-btn adm-btn-sm" disabled={resumeBusy} onClick={() => void viewResume(true)}><Download size={13} /> Download</button>
              </div>
            </div>
          ) : (
            <div className="adm-callout"><FileX size={16} /><span>{data.resume_id ? 'The attached resume is no longer available.' : 'No resume was attached to this application.'}</span></div>
          )}

          <h3 className="adm-h3"><CalendarClock size={15} /> Interviews</h3>
          {data.interviews.length === 0 ? <p className="adm-muted adm-small">No interviews.</p> : (
            <ul className="adm-iv-list">
              {data.interviews.map((iv) => {
                const zone = formatInZone(iv.scheduled_at, iv.timezone)
                return (
                  <li key={iv.id}>
                    <div className="adm-iv-head"><strong>{formatInterviewTime(iv.scheduled_at, iv.ends_at)}</strong><InterviewStatusBadge status={iv.status} /></div>
                    {zone && <span className="adm-muted adm-small">Scheduled as {zone}</span>}
                    <span className="adm-small">{iv.interview_mode === 'online' ? (safeUrl(iv.meeting_url) ? <a className="adm-link" href={safeUrl(iv.meeting_url)!} target="_blank" rel="noopener noreferrer"><Video size={13} /> Meeting link</a> : 'Online') : iv.location ? <><MapPin size={13} className="adm-inline-icon" />{iv.location}</> : <span className="adm-muted">No location recorded</span>}</span>
                  </li>
                )
              })}
            </ul>
          )}
          {data.interviews.some((i) => i.status === 'scheduled') && <button type="button" className="adm-link adm-small" onClick={() => admin.navigate('interviews')}>Manage in Interviews →</button>}

          <h3 className="adm-h3"><History size={15} /> History</h3>
          {data.events === null ? (
            isMissingMigration(data.eventsError) ? <p className="adm-muted adm-small">History needs the recruiter workflow migration.</p> : <ErrorBox error={data.eventsError} />
          ) : (
            <ol className="adm-timeline">
              {!data.events.some((e) => e.event_type === 'submitted') && <li><span className="adm-timeline-dot" /><div><strong>Application received</strong><span>{formatDateTime(data.applied_at)}</span></div></li>}
              {data.events.map((e) => (
                <li key={e.id}>
                  <span className="adm-timeline-dot" />
                  <div>
                    <strong>{e.event_type === 'status_changed' ? `${appStatusLabel(e.from_status)} → ${appStatusLabel(e.to_status)}` : EVENT_LABEL[e.event_type] ?? e.event_type}</strong>
                    <span>{formatDateTime(e.created_at)}</span>
                    {e.note && <em>{e.note}</em>}
                  </div>
                </li>
              ))}
              {!data.events.some((e) => e.event_type === 'submitted') && <li className="adm-timeline-note">Changes before history tracking was enabled were not recorded.</li>}
            </ol>
          )}

          <section className="adm-danger-zone">
            <h3 className="adm-h3">Administrative override</h3>
            <p className="adm-muted adm-small">Recruiters normally manage status. Use this only to correct mistakes or resolve disputes. The change is recorded in the history and the audit log.</p>
            <div className="adm-role-row">
              <label className="adm-field-inline">
                <span>Status</span>
                <select value={draft || data.status} onChange={(e) => setDraft(e.target.value)} disabled={busy}>
                  {!(SETTABLE as readonly string[]).includes(data.status) && <option value={data.status}>{appStatusLabel(data.status)} (current)</option>}
                  {SETTABLE.map((s) => <option key={s} value={s}>{APP_STATUS_META[s].label}</option>)}
                </select>
              </label>
              <button type="button" className="adm-btn" disabled={busy || !draft || draft === data.status} onClick={() => void applyStatus()}>Apply</button>
            </div>
          </section>
        </>
      )}
    </Drawer>
  )
}
