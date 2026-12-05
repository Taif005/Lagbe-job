import { useState, type FormEvent } from 'react'
import { Globe } from 'lucide-react'
import { useAsync } from '../dashboard/hooks'
import { db, errorMessage, one } from '../dashboard/lib'
import { ErrorBox, Modal } from '../dashboard/ui'
import { useRecruiter } from './context'
import type { InterviewTarget } from './types'
import {
  fromLocalInputs, isOverlapError, LOCAL_TZ, rescheduleInterview, scheduleInterview, toLocalInputs, type InterviewInput,
} from './workflow'

type Candidate = { id: string; label: string }

/** Applications eligible for a new interview: my jobs, not hired/rejected, no scheduled interview. */
async function loadCandidates(recruiterId: string): Promise<Candidate[]> {
  const { data, error } = await db()
    .from('applications')
    .select('id, status, job:jobs!inner(title, recruiter_id), applicant:profiles(full_name), interviews(status)')
    .eq('job.recruiter_id', recruiterId)
    .not('status', 'in', '(hired,rejected)')
    .order('applied_at', { ascending: false })
    .limit(300)
  if (error) throw error
  return (data ?? [])
    .filter((a) => !((a.interviews ?? []) as { status: string }[]).some((i) => i.status === 'scheduled'))
    .map((a) => {
      const job = one(a.job as { title: string } | { title: string }[] | null)
      const applicant = one(a.applicant as { full_name: string | null } | { full_name: string | null }[] | null)
      return { id: a.id as string, label: `${applicant?.full_name || 'Applicant'} — ${job?.title ?? 'Job'}` }
    })
}

const DURATIONS = [15, 30, 45, 60, 90, 120]

export function InterviewForm({ target, onClose }: { target: InterviewTarget | null; onClose: () => void }) {
  const r = useRecruiter()
  const existing = target?.interview
  const needsPicker = !target
  const candidates = useAsync(() => (needsPicker ? loadCandidates(r.me.id) : Promise.resolve([])), [needsPicker])

  const initial = existing ? toLocalInputs(existing.scheduled_at) : { date: '', time: '10:00' }
  const initialEnd = existing?.ends_at ? toLocalInputs(existing.ends_at) : null
  const [applicationId, setApplicationId] = useState(target?.applicationId ?? '')
  const [date, setDate] = useState(initial.date)
  const [start, setStart] = useState(initial.time)
  const [end, setEnd] = useState(initialEnd?.time ?? '')
  const [mode, setMode] = useState<'online' | 'in_person'>(existing?.interview_mode ?? 'online')
  const [meetingUrl, setMeetingUrl] = useState(existing?.meeting_url ?? '')
  const [location, setLocation] = useState(existing?.location ?? '')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const applyDuration = (minutes: number) => {
    const s = fromLocalInputs(date || new Date().toISOString().slice(0, 10), start)
    if (!s) return
    const e = new Date(s.getTime() + minutes * 60000)
    setEnd(`${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`)
  }

  const validate = (): InterviewInput | null => {
    const errs: Record<string, string> = {}
    if (!applicationId) errs.application = 'Choose an applicant.'
    const s = fromLocalInputs(date, start)
    const e = fromLocalInputs(date, end)
    if (!date) errs.date = 'Choose a date.'
    if (!s) errs.start = 'Choose a valid start time.'
    else if (s.getTime() <= Date.now()) errs.start = 'The interview must start in the future.'
    if (!e) errs.end = 'Choose an end time.'
    else if (s && e.getTime() <= s.getTime()) errs.end = 'End time must be after the start time (same day).'
    else if (s && e.getTime() - s.getTime() > 8 * 3600000) errs.end = 'An interview cannot be longer than 8 hours.'
    if (mode === 'online') {
      try {
        const u = new URL(meetingUrl.trim())
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error()
      } catch { errs.meetingUrl = 'Enter a full meeting link, e.g. https://meet.google.com/…' }
    }
    if (mode === 'in_person' && location.trim().length < 3) errs.location = 'Enter the interview address or location.'
    if (location.length > 300) errs.location = 'Keep the location under 300 characters.'
    if (notes.length > 2000) errs.notes = 'Keep instructions under 2000 characters.'
    setErrors(errs)
    if (Object.keys(errs).length || !s || !e) return null
    return { startsAt: s.toISOString(), endsAt: e.toISOString(), mode, meetingUrl: meetingUrl.trim(), location: location.trim(), notes: notes.trim(), timezone: LOCAL_TZ, allowOverlap: false }
  }

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    if (saving) return
    const input = validate()
    if (!input) return
    // Same comparison the database makes: nothing changed → nothing to save or notify.
    const sameTime = !!existing && Date.parse(existing.scheduled_at) === Date.parse(input.startsAt)
      && (existing.ends_at ? Date.parse(existing.ends_at) : null) === Date.parse(input.endsAt)
    if (existing) {
      const norm = (v: string | null | undefined) => (v ?? '').trim() || null
      const sameDetails = existing.interview_mode === input.mode
        && norm(existing.meeting_url) === (input.mode === 'online' ? norm(input.meetingUrl) : null)
        && norm(existing.location) === (input.mode === 'in_person' ? norm(input.location) : null)
        && norm(existing.notes) === norm(input.notes)
      if (sameTime && sameDetails) { r.toast('No changes to save. The applicant was not notified.', 'info'); return }
    }
    setSaving(true)
    try {
      await r.ensureRecruiter()
      const run = (i: InterviewInput) => existing ? rescheduleInterview(existing.id, i) : scheduleInterview(applicationId, i)
      try {
        await run(input)
      } catch (e) {
        if (!isOverlapError(e)) throw e
        const { confirmed } = await r.confirm({ title: 'Time conflict', message: `${errorMessage(e)} Schedule this interview anyway?`, confirmLabel: 'Schedule anyway' })
        if (!confirmed) return
        await run({ ...input, allowOverlap: true })
      }
      r.toast(existing ? (sameTime ? 'Interview details updated. The applicant has been notified in Job Lagbe.' : 'Interview rescheduled. The applicant has been notified in Job Lagbe.') : 'Interview scheduled. The applicant has been notified in Job Lagbe.', 'success')
      r.notifyChanged()
      onClose()
    } catch (e) {
      r.toast(`Could not save the interview: ${errorMessage(e)}`, 'error')
    } finally { setSaving(false) }
  }

  const today = new Date()
  const minDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const err = (k: string) => errors[k] ? <span className="adm-field-error" role="alert">{errors[k]}</span> : null

  return (
    <Modal
      open
      wide
      title={existing ? 'Reschedule interview' : 'Schedule interview'}
      onClose={onClose}
      footer={<>
        <button type="button" className="adm-btn" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" form="interview-form" className="adm-btn adm-btn-primary" disabled={saving}>{saving ? 'Saving…' : existing ? 'Save new time' : 'Schedule interview'}</button>
      </>}
    >
      <form id="interview-form" className="adm-form" onSubmit={submit} noValidate>
        {target ? (
          <p className="adm-small"><strong>{target.applicantName}</strong> · {target.jobTitle}</p>
        ) : candidates.error ? <ErrorBox error={candidates.error} onRetry={candidates.reload} /> : (
          <label className="adm-field">
            <span>Applicant and job *</span>
            <select value={applicationId} onChange={(e) => setApplicationId(e.target.value)} disabled={candidates.loading} aria-invalid={!!errors.application}>
              <option value="">{candidates.loading ? 'Loading applicants…' : (candidates.data?.length ? 'Choose an applicant…' : 'No applicants available to schedule')}</option>
              {(candidates.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            {err('application')}
          </label>
        )}

        <div className="adm-form-grid adm-form-grid-3">
          <label className="adm-field"><span>Date *</span><input type="date" value={date} min={minDate} onChange={(e) => setDate(e.target.value)} required aria-invalid={!!errors.date} />{err('date')}</label>
          <label className="adm-field"><span>Start time *</span><input type="time" value={start} onChange={(e) => setStart(e.target.value)} required aria-invalid={!!errors.start} />{err('start')}</label>
          <label className="adm-field"><span>End time *</span><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required aria-invalid={!!errors.end} />{err('end')}</label>
        </div>
        <div className="adm-duration" role="group" aria-label="Quick duration">
          <span className="adm-muted adm-small">Duration:</span>
          {DURATIONS.map((m) => <button key={m} type="button" className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => applyDuration(m)}>{m < 60 ? `${m} min` : `${m / 60} h`}</button>)}
        </div>
        <p className="adm-muted adm-small adm-tz"><Globe size={12} /><span>Times are in your timezone: <strong>{LOCAL_TZ}</strong>. Applicants see the time converted to their own timezone, and the notification states the timezone explicitly.</span></p>

        <fieldset className="adm-segment-wrap">
          <legend>Interview type *</legend>
          <div className="adm-segment">
            <label className={mode === 'online' ? 'is-active' : ''}><input type="radio" name="mode" checked={mode === 'online'} onChange={() => setMode('online')} /> Online</label>
            <label className={mode === 'in_person' ? 'is-active' : ''}><input type="radio" name="mode" checked={mode === 'in_person'} onChange={() => setMode('in_person')} /> In person</label>
          </div>
        </fieldset>

        {mode === 'online' ? (
          <label className="adm-field"><span>Meeting link *</span><input type="url" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} placeholder="https://meet.google.com/abc-defg-hij" maxLength={500} aria-invalid={!!errors.meetingUrl} />{err('meetingUrl')}</label>
        ) : (
          <label className="adm-field"><span>Location *</span><input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Office address, floor, room" maxLength={300} aria-invalid={!!errors.location} />{err('location')}</label>
        )}
        <label className="adm-field"><span>Instructions for the applicant (optional)</span><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="What to prepare, who they will meet, documents to bring…" />{err('notes')}</label>
        <p className="adm-muted adm-small">The applicant receives an in-app Job Lagbe notification. No email or SMS is sent.</p>
      </form>
    </Modal>
  )
}
