import { useState, type FormEvent } from 'react'
import { Globe } from 'lucide-react'
import { useAdmin } from './hooks'
import { db, errorMessage } from './lib'
import { Modal } from '../dashboard/ui'
import { fromLocalInputs, LOCAL_TZ, toLocalInputs } from '../dashboard/status'

export type InterviewRecord = {
  id: string
  application_id: string
  scheduled_at: string
  ends_at: string | null
  status: string
  interview_mode: 'online' | 'in_person' | null
  meeting_url: string | null
  location: string | null
  notes: string | null
  timezone: string | null
  cancel_reason: string | null
  created_at: string
}

/** Admin reschedule dialog. All checks are repeated server-side in admin_reschedule_interview(). */
export function InterviewReschedule({ interview, label, onClose }: { interview: InterviewRecord; label: string; onClose: () => void }) {
  const admin = useAdmin()
  const start0 = toLocalInputs(interview.scheduled_at)
  const end0 = interview.ends_at ? toLocalInputs(interview.ends_at) : null
  const [date, setDate] = useState(start0.date)
  const [start, setStart] = useState(start0.time)
  const [end, setEnd] = useState(end0?.time ?? '')
  const [mode, setMode] = useState<'online' | 'in_person'>(interview.interview_mode ?? 'online')
  const [meetingUrl, setMeetingUrl] = useState(interview.meeting_url ?? '')
  const [location, setLocation] = useState(interview.location ?? '')
  const [notes, setNotes] = useState(interview.notes ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const errs: Record<string, string> = {}
    const s = fromLocalInputs(date, start)
    const en = fromLocalInputs(date, end)
    if (!s) errs.start = 'Choose a valid date and start time.'
    else if (s.getTime() <= Date.now()) errs.start = 'The new time must be in the future.'
    if (!en) errs.end = 'Choose an end time.'
    else if (s && en.getTime() <= s.getTime()) errs.end = 'End time must be after the start time.'
    if (mode === 'online') {
      try { const u = new URL(meetingUrl.trim()); if (!['http:', 'https:'].includes(u.protocol)) throw new Error() } catch { errs.meetingUrl = 'Enter a full https:// meeting link.' }
    } else if (location.trim().length < 3) errs.location = 'Enter the interview location.'
    setErrors(errs)
    if (Object.keys(errs).length || !s || !en) return
    setSaving(true)
    try {
      await admin.ensureAdmin()
      const { error } = await db().rpc('admin_reschedule_interview', {
        p_interview_id: interview.id, p_starts_at: s.toISOString(), p_ends_at: en.toISOString(), p_mode: mode,
        p_meeting_url: mode === 'online' ? meetingUrl.trim() : null, p_location: mode === 'in_person' ? location.trim() : null,
        p_notes: notes.trim() || null, p_timezone: LOCAL_TZ,
      })
      if (error) throw error
      admin.toast('Interview rescheduled. The applicant has been notified in Job Lagbe.', 'success')
      admin.notifyChanged()
      onClose()
    } catch (err) {
      admin.toast(`Could not reschedule: ${errorMessage(err)}`, 'error')
    } finally { setSaving(false) }
  }

  const err = (k: string) => errors[k] ? <span className="adm-field-error" role="alert">{errors[k]}</span> : null

  return (
    <Modal open wide title="Reschedule interview" onClose={onClose} footer={<>
      <button type="button" className="adm-btn" onClick={onClose} disabled={saving}>Cancel</button>
      <button type="submit" form="admin-iv-form" className="adm-btn adm-btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save new time'}</button>
    </>}>
      <form id="admin-iv-form" className="adm-form" onSubmit={submit} noValidate>
        <p className="adm-small"><strong>{label}</strong></p>
        <div className="adm-form-grid adm-form-grid-3">
          <label className="adm-field"><span>Date *</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="adm-field"><span>Start *</span><input type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={!!errors.start} />{err('start')}</label>
          <label className="adm-field"><span>End *</span><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} aria-invalid={!!errors.end} />{err('end')}</label>
        </div>
        <p className="adm-muted adm-small adm-tz"><Globe size={12} /><span>Times are in your timezone: <strong>{LOCAL_TZ}</strong>.</span></p>
        <fieldset className="adm-segment-wrap">
          <legend>Interview type *</legend>
          <div className="adm-segment">
            <label className={mode === 'online' ? 'is-active' : ''}><input type="radio" name="admin-mode" checked={mode === 'online'} onChange={() => setMode('online')} /> Online</label>
            <label className={mode === 'in_person' ? 'is-active' : ''}><input type="radio" name="admin-mode" checked={mode === 'in_person'} onChange={() => setMode('in_person')} /> In person</label>
          </div>
        </fieldset>
        {mode === 'online'
          ? <label className="adm-field"><span>Meeting link *</span><input type="url" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} maxLength={500} aria-invalid={!!errors.meetingUrl} />{err('meetingUrl')}</label>
          : <label className="adm-field"><span>Location *</span><input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={300} aria-invalid={!!errors.location} />{err('location')}</label>}
        <label className="adm-field"><span>Instructions (optional)</span><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></label>
        <p className="adm-muted adm-small">Saving notifies the applicant in Job Lagbe (no email/SMS) and records the change in the audit log.</p>
      </form>
    </Modal>
  )
}
