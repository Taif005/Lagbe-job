import { CalendarPlus, Download, MapPin, Video } from 'lucide-react'
import { safeUrl } from '../dashboard/lib'
import { formatInterviewTime, formatInZone, InterviewStatusBadge } from '../dashboard/status'
import { useApplicant } from './context'
import { downloadIcs, googleCalendarUrl } from './api'
import type { MyInterview } from './types'

/** One interview, as the applicant sees it. Details are controlled by the recruiter. */
export function InterviewCard({ iv, showJob = false }: { iv: MyInterview; showJob?: boolean }) {
  const a = useApplicant()
  const upcoming = iv.status === 'scheduled' && new Date(iv.scheduled_at).getTime() > Date.now()
  const url = safeUrl(iv.meeting_url)
  const zone = formatInZone(iv.scheduled_at, iv.timezone)
  return (
    <article className={`adm-iv-card ${iv.status === 'cancelled' ? 'is-cancelled' : ''}`}>
      <header>
        <div>
          {showJob && <button type="button" className="adm-link" onClick={() => a.openApplication(iv.application_id)}><strong>{iv.job?.title ?? 'Interview'}</strong></button>}
          {showJob && <span className="adm-muted adm-small"> · {iv.job?.company}</span>}
          <p className="adm-iv-when">{formatInterviewTime(iv.scheduled_at, iv.ends_at)}</p>
          {zone && <span className="adm-muted adm-small">Recruiter's time: {zone}</span>}
        </div>
        <InterviewStatusBadge status={iv.status} />
      </header>
      {iv.status === 'cancelled' ? (
        <p className="adm-small">This interview was cancelled.{iv.cancel_reason ? ` Reason: ${iv.cancel_reason}` : ''}</p>
      ) : (
        <>
          <p className="adm-small">
            {iv.interview_mode === 'online'
              ? <><Video size={13} className="adm-inline-icon" />Online interview{url && upcoming && <> — <a className="adm-link" href={url} target="_blank" rel="noopener noreferrer">Join meeting</a></>}</>
              : <><MapPin size={13} className="adm-inline-icon" />{iv.location || 'Location will be shared by the recruiter'}</>}
          </p>
          {iv.notes && <p className="adm-longtext adm-small">{iv.notes}</p>}
          {upcoming && (
            <div className="adm-btn-row adm-btn-row-tight">
              <a className="adm-btn adm-btn-sm" href={googleCalendarUrl(iv)} target="_blank" rel="noopener noreferrer"><CalendarPlus size={13} /> Google Calendar</a>
              <button type="button" className="adm-btn adm-btn-sm" onClick={() => downloadIcs(iv)}><Download size={13} /> Calendar file (.ics)</button>
            </div>
          )}
        </>
      )}
    </article>
  )
}
