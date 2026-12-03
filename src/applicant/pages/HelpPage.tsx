import { useState, type FormEvent } from 'react'
import { Send } from 'lucide-react'
import { db, errorMessage } from '../../dashboard/lib'
import { PageHeader, Panel } from '../../dashboard/ui'
import { useApplicant } from '../context'

const FAQ: { q: string; a: string }[] = [
  { q: 'How do I apply for a job?', a: 'Open Browse jobs, click a job to read the details, then click Apply. Choose which resume to send (or upload one) and submit. You can apply to each job once.' },
  { q: 'How do I upload or update my resume?', a: 'Go to My resumes and upload a PDF (max 10 MB). Your newest resume is pre-selected when you apply. To "update", upload the new version — older resumes stay attached to applications you already sent.' },
  { q: 'Why can\'t I delete a resume?', a: 'A resume you sent with an application is kept so the recruiter can always see exactly what you submitted. Resumes you never sent can be deleted.' },
  { q: 'What do the application statuses mean?', a: 'Submitted: received, not reviewed yet. Under review: the recruiter looked at it. Shortlisted: you are being considered further. Interview stage: an interview is scheduled. Hired: you were selected. Not selected: the recruiter will not move forward.' },
  { q: 'How will I know about interviews?', a: 'Scheduled interviews appear on the Interviews page and in your notifications, with the time in your own timezone and the meeting link or location. Job Lagbe does not send email or SMS.' },
  { q: 'How do I prepare for an interview?', a: 'Re-read the job description, prepare short examples of your experience, test your meeting link early for online interviews, and use Interview practice (under Prepare in this dashboard) to rehearse common questions and see which key ideas your answers cover.' },
  { q: 'How do saved jobs work?', a: 'Click the bookmark icon on any job. Saved jobs are stored in your account and show whether the job is still open or you already applied.' },
]

export function HelpPage() {
  const a = useApplicant()
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending) return
    if (subject.trim().length < 3) { setError('Add a short subject.'); return }
    if (message.trim().length < 10) { setError('Describe your question in at least 10 characters.'); return }
    if (!a.myEmail) { setError('Your account email is not available. Use the Contact Us page instead.'); return }
    setError('')
    setSending(true)
    try {
      const { error: err } = await db().from('contact_messages').insert({ name: a.me.full_name || 'Applicant', email: a.myEmail, subject: subject.trim().slice(0, 150), message: message.trim().slice(0, 4000) })
      if (err) throw err
      setSubject(''); setMessage('')
      a.toast('Your message was sent. Replies will appear under My messages.', 'success')
    } catch (err) {
      setError(`Your message was not sent: ${errorMessage(err)}`)
    } finally { setSending(false) }
  }

  return (
    <>
      <PageHeader title="Help & support" description="Answers to common questions, and a way to contact the Job Lagbe team." />
      <div className="adm-grid-2 adm-grid-2-wide">
        <Panel title="Frequently asked questions">
          <div className="adm-faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </Panel>
        <Panel title="Contact support">
          <form className="adm-form" onSubmit={submit} noValidate>
            <p className="adm-muted adm-small">Sent as {a.me.full_name || 'you'} ({a.myEmail}). Our replies appear under <button type="button" className="adm-link" onClick={() => a.navigate('messages')}>My messages</button>, where you can also follow up.</p>
            <label className="adm-field"><span>Subject</span><input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} /></label>
            <label className="adm-field"><span>Message</span><textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} /></label>
            {error && <span className="adm-field-error" role="alert">{error}</span>}
            <div className="adm-btn-row"><button type="submit" className="adm-btn adm-btn-primary" disabled={sending}><Send size={14} /> {sending ? 'Sending…' : 'Send message'}</button></div>
          </form>
        </Panel>
      </div>
    </>
  )
}
