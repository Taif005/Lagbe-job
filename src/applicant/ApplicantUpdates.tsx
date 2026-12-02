import { useEffect, useState } from 'react'
import { Bell, CalendarClock, MapPin, Video } from 'lucide-react'
import { supabase } from '../lib/supabase'

/** Human-readable labels for application statuses (see recruiter workflow migration). */
export const APPLICATION_STATUS_LABEL: Record<string, string> = {
  submitted: 'Submitted',
  reviewed: 'Reviewed',
  shortlisted: 'Shortlisted',
  interview: 'Interview stage',
  hired: 'Hired',
  rejected: 'Not selected',
}

type Notification = { id: string; message: string | null; created_at: string; read_at: string | null }
type Interview = {
  id: string
  scheduled_at: string
  ends_at: string | null
  status: string
  interview_mode: string | null
  meeting_url: string | null
  location: string | null
  notes: string | null
  cancel_reason: string | null
  job: { title: string; company: string } | null
}

const INTERVIEW_LABEL: Record<string, string> = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled', no_show: 'Missed' }

function when(startIso: string, endIso: string | null) {
  const s = new Date(startIso)
  const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  const tz = s.toLocaleTimeString(undefined, { timeZoneName: 'short' }).split(' ').pop()
  return `${s.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${time(s)}${endIso ? `–${time(new Date(endIso))}` : ''} ${tz ?? ''}`
}

function safeHttpUrl(value: string | null): string | null {
  if (!value) return null
  try { const u = new URL(value); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null } catch { return null }
}

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)

/**
 * Applicant-facing notifications and interview invitations.
 * RLS ensures applicants only ever receive their own rows.
 */
export function ApplicantUpdates({ userId }: { userId: string }) {
  const [notifications, setNotifications] = useState<Notification[] | null>(null)
  const [interviews, setInterviews] = useState<Interview[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const client = supabase
    if (!client) return
    let cancelled = false
    void Promise.all([
      client.from('notifications').select('id, message, created_at, read_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10),
      client.from('interviews')
        .select('id, scheduled_at, ends_at, status, interview_mode, meeting_url, location, notes, cancel_reason, application:applications!inner(employee_id, job:jobs(title, company))')
        .eq('application.employee_id', userId)
        .order('scheduled_at', { ascending: false })
        .limit(10),
    ]).then(([n, i]) => {
      if (cancelled) return
      setNotifications(n.error ? [] : (n.data ?? []) as Notification[])
      if (i.error) { setUnavailable(true); setInterviews([]); return }
      setInterviews((i.data ?? []).map((row) => {
        const app = one(row.application as unknown as { job: unknown } | { job: unknown }[])
        return { ...row, job: one(app?.job as { title: string; company: string } | null) } as Interview
      }))
    })
    return () => { cancelled = true }
  }, [userId, tick])

  const markAllRead = async () => {
    if (!supabase) return
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null)
    setTick((t) => t + 1)
  }

  const unread = (notifications ?? []).filter((n) => !n.read_at).length
  const upcoming = (interviews ?? []).filter((i) => i.status === 'scheduled' && new Date(i.scheduled_at).getTime() > Date.now())
  const others = (interviews ?? []).filter((i) => !upcoming.includes(i))

  return (
    <>
      <div className="admin-panel">
        <h2><CalendarClock size={20} /> My interviews</h2>
        {interviews === null ? <p className="muted-copy">Loading interviews...</p>
          : interviews.length === 0 ? <p className="muted-copy">{unavailable ? 'Interview details are not available yet.' : 'No interviews yet. When a recruiter schedules one, it will appear here.'}</p>
          : (
            <div className="resume-list">
              {[...upcoming.reverse(), ...others].map((iv) => {
                const url = safeHttpUrl(iv.meeting_url)
                return (
                  <div className="applicant-card" key={iv.id}>
                    <div className="applicant-card-header">
                      <div>
                        <h3>{iv.job?.title ?? 'Interview'}</h3>
                        <p className="muted-copy">{iv.job?.company} · {when(iv.scheduled_at, iv.ends_at)}</p>
                      </div>
                      <span className="job-tag">{INTERVIEW_LABEL[iv.status] ?? iv.status}</span>
                    </div>
                    {iv.status === 'scheduled' && (iv.interview_mode === 'online'
                      ? url && <p><a className="inline-link" href={url} target="_blank" rel="noopener noreferrer"><Video size={15} /> Join online interview</a></p>
                      : iv.location && <p><MapPin size={15} style={{ display: 'inline', verticalAlign: '-2px' }} /> {iv.location}</p>)}
                    {iv.notes && iv.status === 'scheduled' && <p className="muted-copy">{iv.notes}</p>}
                    {iv.status === 'cancelled' && iv.cancel_reason && <p className="muted-copy">Reason: {iv.cancel_reason}</p>}
                  </div>
                )
              })}
            </div>
          )}
      </div>

      <div className="admin-panel">
        <div className="admin-dashboard-toolbar">
          <h2><Bell size={20} /> Notifications {unread > 0 && <span className="job-tag">{unread} new</span>}</h2>
          {unread > 0 && <button type="button" className="button button-outline button-small" onClick={() => void markAllRead()}>Mark all as read</button>}
        </div>
        {notifications === null ? <p className="muted-copy">Loading notifications...</p>
          : notifications.length === 0 ? <p className="muted-copy">No notifications yet. Updates about your applications will appear here.</p>
          : (
            <ul className="notification-list">
              {notifications.map((n) => (
                <li key={n.id} className={n.read_at ? '' : 'is-unread'}>
                  <span>{n.message}</span>
                  <small>{new Date(n.created_at).toLocaleString()}</small>
                </li>
              ))}
            </ul>
          )}
      </div>
    </>
  )
}
