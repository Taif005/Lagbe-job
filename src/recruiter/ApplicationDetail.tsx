import { useState } from 'react'
import {
  CalendarClock, CalendarPlus, CheckCircle2, Download, Eye, FileText, FileX, Handshake, History, MapPin, Phone,
  RotateCcw, Star, StarOff, ThumbsDown, Trophy, Video, XCircle,
} from 'lucide-react'
import { useAsync } from '../dashboard/hooks'
import { db, errorMessage, formatDate, formatDateTime, isMissingMigration, one, openResumeFile, safeUrl } from '../dashboard/lib'
import { Avatar, DetailGrid, Drawer, ErrorBox, LongText } from '../dashboard/ui'
import { useRecruiter } from './context'
import type { ApplicantProfile, ApplicationEvent, Interview, ResumeMeta } from './types'
import {
  appStatusLabel, ApplicationStatusBadge, formatInterviewTime, formatInZone, InterviewStatusBadge,
  setApplicationStatus, setInterviewStatus, type AppStatus,
} from './workflow'

type Detail = {
  id: string
  status: string
  applied_at: string
  resume_id: string | null
  job: { id: string; title: string; company: string }
  applicant: ApplicantProfile | null
  resume: ResumeMeta | null
  interviews: Interview[]
  events: ApplicationEvent[] | null
  eventsError: unknown
}

async function loadDetail(id: string, recruiterId: string): Promise<Detail> {
  const client = db()
  const { data, error } = await client
    .from('applications')
    .select('id, status, applied_at, resume_id, job:jobs!inner(id, title, company, recruiter_id), applicant:profiles(id, full_name, phone, location, headline, skills, experience, education, profile_photo_url), resume:resumes(id, file_name, created_at)')
    .eq('id', id)
    .eq('job.recruiter_id', recruiterId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This application was not found among applications to your jobs.')
  const [ivs, events] = await Promise.all([
    client.from('interviews').select('*').eq('application_id', id).order('scheduled_at', { ascending: false }),
    client.from('application_events').select('id, event_type, from_status, to_status, interview_id, note, created_at').eq('application_id', id).order('created_at'),
  ])
  if (ivs.error) throw ivs.error
  return {
    id: data.id as string,
    status: data.status as string,
    applied_at: data.applied_at as string,
    resume_id: data.resume_id as string | null,
    job: one(data.job) as Detail['job'],
    applicant: one(data.applicant) as ApplicantProfile | null,
    resume: one(data.resume) as ResumeMeta | null,
    interviews: (ivs.data ?? []) as Interview[],
    events: events.error ? null : (events.data ?? []) as ApplicationEvent[],
    eventsError: events.error,
  }
}

const EVENT_LABEL: Record<string, string> = {
  submitted: 'Application received',
  interview_scheduled: 'Interview scheduled',
  interview_rescheduled: 'Interview rescheduled',
  interview_cancelled: 'Interview cancelled',
  interview_completed: 'Interview completed',
  interview_no_show: 'Applicant did not attend interview',
  note: 'Note added',
}

export function ApplicationDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const r = useRecruiter()
  const { data, loading, error, reload } = useAsync(() => loadDetail(id, r.me.id), [id, r.refreshKey])
  const [busy, setBusy] = useState(false)
  const [resumeBusy, setResumeBusy] = useState<'view' | 'download' | null>(null)

  const name = data?.applicant?.full_name || 'Applicant'
  const scheduled = data?.interviews.find((i) => i.status === 'scheduled') ?? null

  const changeStatus = async (next: AppStatus, opts: { confirmTitle?: string; message?: string; danger?: boolean; askNote?: boolean; success: string }) => {
    if (!data || busy) return
    let note = ''
    if (opts.confirmTitle) {
      const res = await r.confirm({
        title: opts.confirmTitle,
        message: opts.message ?? '',
        confirmLabel: opts.confirmTitle,
        danger: opts.danger,
        inputLabel: opts.askNote ? 'Private note (optional, visible to you only)' : undefined,
      })
      if (!res.confirmed) return
      note = res.input
    }
    setBusy(true)
    try {
      await r.ensureRecruiter()
      await setApplicationStatus(data.id, next, note)
      r.toast(opts.success, 'success')
      r.notifyChanged()
    } catch (e) {
      r.toast(`Could not update the application: ${errorMessage(e)}`, 'error')
      reload()
    } finally { setBusy(false) }
  }

  const openResume = async (download: boolean) => {
    if (!data?.resume) return
    setResumeBusy(download ? 'download' : 'view')
    try { await openResumeFile(data.resume, { download }) }
    catch (e) { r.toast(errorMessage(e), 'error') }
    finally { setResumeBusy(null) }
  }

  const interviewAction = async (iv: Interview, status: 'completed' | 'cancelled' | 'no_show') => {
    const res = await r.confirm(status === 'cancelled' ? {
      title: 'Cancel interview',
      message: `Cancel the interview on ${formatInterviewTime(iv.scheduled_at, iv.ends_at)}? ${name} will be notified in their Job Lagbe notifications.`,
      confirmLabel: 'Cancel interview',
      danger: true,
      inputLabel: 'Reason (optional, shared with the applicant)',
    } : {
      title: status === 'completed' ? 'Mark interview completed' : 'Mark as no-show',
      message: status === 'completed' ? 'Record that this interview took place. You can then shortlist, hire or reject the applicant.' : 'Record that the applicant did not attend this interview.',
      confirmLabel: status === 'completed' ? 'Mark completed' : 'Mark no-show',
    })
    if (!res.confirmed) return
    setBusy(true)
    try {
      await r.ensureRecruiter()
      await setInterviewStatus(iv.id, status, res.input)
      r.toast(status === 'cancelled' ? 'Interview cancelled. The applicant has been notified.' : 'Interview updated.', 'success')
      r.notifyChanged()
    } catch (e) {
      r.toast(`Could not update the interview: ${errorMessage(e)}`, 'error')
    } finally { setBusy(false) }
  }

  const status = data?.status ?? ''
  const final = status === 'hired' || status === 'rejected'

  return (
    <Drawer
      open
      onClose={onClose}
      title={data ? name : 'Application'}
      subtitle={data && <span className="adm-inline-badges"><ApplicationStatusBadge status={data.status} /> <span>{data.job.title}</span></span>}
    >
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /><span className="adm-skel" /></div>}
      {data && (
        <>
          {/* -------------------------------------------- decision bar */}
          <section className="adm-decision" aria-label="Application actions">
            <div className="adm-btn-row">
              {status === 'submitted' && (
                <button type="button" className="adm-btn" disabled={busy} onClick={() => void changeStatus('reviewed', { success: 'Moved to screening.' })}><CheckCircle2 size={14} /> Move to screening</button>
              )}
              {(status === 'submitted' || status === 'reviewed') && (
                <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={() => void changeStatus('shortlisted', { success: `${name} has been shortlisted and notified.` })}><Star size={14} /> Shortlist</button>
              )}
              {status === 'shortlisted' && (
                <button type="button" className="adm-btn" disabled={busy} onClick={() => void changeStatus('reviewed', { confirmTitle: 'Remove from shortlist', message: `Move ${name} back to “Screening”? The applicant is not notified about this change.`, success: 'Removed from shortlist.' })}><StarOff size={14} /> Remove from shortlist</button>
              )}
              {!final && !scheduled && (
                <button type="button" className="adm-btn" disabled={busy} onClick={() => r.openInterviewForm({ applicationId: data.id, applicantName: name, jobTitle: data.job.title })}><CalendarPlus size={14} /> Schedule interview</button>
              )}
              {(status === 'shortlisted' || status === 'interview') && (
                <button type="button" className="adm-btn" disabled={busy} onClick={() => void changeStatus('offered', { confirmTitle: 'Move to offer', message: `Move ${name} to the offer stage for “${data.job.title}”? They get an in-app notification. No email is sent — share the offer details with them yourself.`, askNote: true, success: `${name} moved to the offer stage.` })}><Handshake size={14} /> Make offer</button>
              )}
              {(status === 'shortlisted' || status === 'interview' || status === 'offered') && (
                <button type="button" className="adm-btn" disabled={busy} onClick={() => void changeStatus('hired', { confirmTitle: 'Mark as hired', message: `Mark ${name} as hired for “${data.job.title}”? They will be notified.`, askNote: true, success: `${name} marked as hired.` })}><Trophy size={14} /> Hire</button>
              )}
              {!final && (
                <button type="button" className="adm-btn adm-btn-danger" disabled={busy} onClick={() => void changeStatus('rejected', { confirmTitle: 'Reject application', message: `Reject ${name}'s application for “${data.job.title}”? They will receive a polite notification. Their applications to your other jobs are not affected.${scheduled ? ' Their scheduled interview stays on the calendar — cancel it separately if needed.' : ''}`, danger: true, askNote: true, success: 'Application rejected.' })}><ThumbsDown size={14} /> Reject</button>
              )}
              {final && (
                <button type="button" className="adm-btn" disabled={busy} onClick={() => void changeStatus('reviewed', { confirmTitle: 'Reopen application', message: `Move this application from “${appStatusLabel(status)}” back to “Screening”? The applicant is not notified.`, success: 'Application reopened.' })}><RotateCcw size={14} /> Reopen</button>
              )}
            </div>
          </section>

          {/* -------------------------------------------- applicant */}
          <div className="adm-profile-head">
            <Avatar name={name} url={data.applicant?.profile_photo_url} size={52} />
            <div>
              <strong>{name}</strong>
              <span>{data.applicant?.headline || 'No headline provided'}</span>
              <span className="adm-muted adm-small">Applied {formatDateTime(data.applied_at)} · <button type="button" className="adm-link" onClick={() => r.openJob(data.job.id)}>{data.job.title}</button></span>
            </div>
          </div>
          {!data.applicant && <p className="adm-callout">This applicant's profile is not available.</p>}
          {data.applicant && (
            <>
              <DetailGrid items={[
                ['Location', data.applicant.location ? <><MapPin size={12} className="adm-inline-icon" />{data.applicant.location}</> : null],
                ['Phone', data.applicant.phone ? <a className="adm-link" href={`tel:${data.applicant.phone.replace(/[^\d+]/g, '')}`}><Phone size={12} /> {data.applicant.phone}</a> : null],
              ]} />
              <h4 className="adm-h4">Skills</h4><LongText value={data.applicant.skills} />
              <h4 className="adm-h4">Experience</h4><LongText value={data.applicant.experience} />
              <h4 className="adm-h4">Education</h4><LongText value={data.applicant.education} />
            </>
          )}

          {/* -------------------------------------------- resume */}
          <h3 className="adm-h3"><FileText size={15} /> Resume</h3>
          {data.resume ? (
            <div className="adm-resume-card">
              <FileText size={20} aria-hidden="true" />
              <div><strong className="adm-ellipsis">{data.resume.file_name}</strong><span className="adm-muted adm-small">Uploaded {formatDate(data.resume.created_at)} · attached to this application</span></div>
              <div className="adm-resume-actions">
                <button type="button" className="adm-btn adm-btn-sm" disabled={!!resumeBusy} onClick={() => void openResume(false)}><Eye size={13} /> {resumeBusy === 'view' ? 'Opening…' : 'View'}</button>
                <button type="button" className="adm-btn adm-btn-sm" disabled={!!resumeBusy} onClick={() => void openResume(true)}><Download size={13} /> {resumeBusy === 'download' ? 'Preparing…' : 'Download'}</button>
              </div>
            </div>
          ) : data.resume_id ? (
            <div className="adm-callout adm-callout-red"><FileX size={16} /><span>A resume was attached, but it is no longer available (it may have been removed, or the resume access policy is missing).</span></div>
          ) : (
            <div className="adm-callout"><FileX size={16} /><span>No resume was attached to this application.</span></div>
          )}
          {data.resume && <p className="adm-muted adm-small">Links are generated on demand and expire after 60 seconds. If a link stops working, click View again.</p>}

          {/* -------------------------------------------- interviews */}
          <h3 className="adm-h3"><CalendarClock size={15} /> Interviews</h3>
          {data.interviews.length === 0 ? <p className="adm-muted adm-small">No interviews scheduled.</p> : (
            <ul className="adm-iv-list">
              {data.interviews.map((iv) => {
                const zone = formatInZone(iv.scheduled_at, iv.timezone)
                const past = new Date(iv.scheduled_at).getTime() <= Date.now()
                return (
                  <li key={iv.id}>
                    <div className="adm-iv-head"><strong>{formatInterviewTime(iv.scheduled_at, iv.ends_at)}</strong><InterviewStatusBadge status={iv.status} /></div>
                    {zone && <span className="adm-muted adm-small">Scheduled as {zone}</span>}
                    <span className="adm-small">
                      {iv.interview_mode === 'online'
                        ? <>{safeUrl(iv.meeting_url) ? <a className="adm-link" href={safeUrl(iv.meeting_url)!} target="_blank" rel="noopener noreferrer"><Video size={13} /> Join meeting</a> : 'Online'}</>
                        : iv.location ? <><MapPin size={13} className="adm-inline-icon" />{iv.location}</> : <span className="adm-muted">No location recorded</span>}
                    </span>
                    {iv.notes && <span className="adm-small adm-muted">{iv.notes}</span>}
                    {iv.cancel_reason && <span className="adm-small adm-muted">Cancellation reason: {iv.cancel_reason}</span>}
                    {iv.status === 'scheduled' && (
                      <div className="adm-btn-row adm-btn-row-tight">
                        <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => r.openInterviewForm({ applicationId: data.id, applicantName: name, jobTitle: data.job.title, interview: iv })}>Reschedule</button>
                        {past && <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => void interviewAction(iv, 'completed')}>Mark completed</button>}
                        {past && <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => void interviewAction(iv, 'no_show')}>No-show</button>}
                        <button type="button" className="adm-btn adm-btn-sm adm-btn-danger" disabled={busy} onClick={() => void interviewAction(iv, 'cancelled')}><XCircle size={13} /> Cancel</button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {/* -------------------------------------------- history */}
          <h3 className="adm-h3"><History size={15} /> History</h3>
          {data.events === null ? (
            isMissingMigration(data.eventsError)
              ? <p className="adm-muted adm-small">History tracking needs the recruiter SQL migration.</p>
              : <ErrorBox error={data.eventsError} />
          ) : (
            <ol className="adm-timeline">
              {!data.events.some((e) => e.event_type === 'submitted') && (
                <li><span className="adm-timeline-dot" /><div><strong>Application received</strong><span>{formatDateTime(data.applied_at)}</span></div></li>
              )}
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
              {!data.events.some((e) => e.event_type === 'submitted') && (
                <li className="adm-timeline-note">Changes made before history tracking was enabled were not recorded.</li>
              )}
            </ol>
          )}
        </>
      )}
    </Drawer>
  )
}
