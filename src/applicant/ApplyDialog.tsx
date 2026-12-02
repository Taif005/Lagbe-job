import { useState } from 'react'
import { CheckCircle2, FileText, Upload } from 'lucide-react'
import { useAsync } from '../dashboard/hooks'
import { db, errorMessage, formatDate, formatDateTime } from '../dashboard/lib'
import { ErrorBox, Modal } from '../dashboard/ui'
import { useApplicant } from './context'
import { applyToJob, ApplicantStatusBadge, APPLICANT_STATUS, resumeLabel, uploadResume, validateResumeFile, type ApplyResult } from './api'
import type { PublicJob, ResumeRow } from './types'

const NONE = '__none__'

export function ApplyDialog({ job, onClose }: { job: Pick<PublicJob, 'id' | 'title' | 'company'>; onClose: () => void }) {
  const a = useApplicant()
  const resumes = useAsync(async () => {
    const { data, error } = await db().from('resumes').select('*').eq('employee_id', a.me.id).order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []) as ResumeRow[]
  }, [])
  const [choice, setChoice] = useState<string>('')
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<(ApplyResult & { resume: ResumeRow | null }) | null>(null)
  const [fileError, setFileError] = useState('')

  const list = resumes.data ?? []
  const selected = choice || (list[0]?.id ?? NONE)
  const selectedResume = list.find((r) => r.id === selected) ?? null

  const onFile = async (file: File | undefined) => {
    const problem = validateResumeFile(file)
    setFileError(problem ?? '')
    if (problem || !file) return
    setUploading(true)
    try {
      const r = await uploadResume(file, a.me.id)
      resumes.reload()
      setChoice(r.id)
      a.toast('Resume uploaded and selected.', 'success')
      a.notifyChanged()
    } catch (e) {
      setFileError(errorMessage(e))
    } finally { setUploading(false) }
  }

  const submit = async () => {
    if (submitting) return
    setSubmitting(true)
    try {
      await a.ensureApplicant()
      const res = await applyToJob(job.id, selected === NONE ? null : selected)
      setResult({ ...res, resume: res.alreadyApplied ? null : selectedResume })
      a.notifyChanged()
      if (!res.alreadyApplied) a.toast(`Your application for ${job.title} was submitted.`, 'success')
    } catch (e) {
      a.toast(`Your application was not submitted: ${errorMessage(e)}`, 'error')
    } finally { setSubmitting(false) }
  }

  if (result) {
    return (
      <Modal open title={result.alreadyApplied ? 'You already applied' : 'Application submitted'} onClose={onClose} footer={<>
        <button type="button" className="adm-btn" onClick={onClose}>Close</button>
        <button type="button" className="adm-btn adm-btn-primary" onClick={() => { onClose(); a.openApplication(result.applicationId) }}>Track application</button>
      </>}>
        <div className="adm-confirm">
          <span className="adm-confirm-icon adm-confirm-ok"><CheckCircle2 size={20} /></span>
          <div className="adm-apply-summary">
            <p><strong>{job.title}</strong> · {job.company}</p>
            <p className="adm-small">{result.alreadyApplied ? 'Applied on' : 'Submitted'} {formatDateTime(result.appliedAt)}</p>
            {!result.alreadyApplied && <p className="adm-small">Resume: {result.resume ? resumeLabel(result.resume) : 'No resume attached'}</p>}
            <p className="adm-small">Status: <ApplicantStatusBadge status={result.status} /></p>
            <p className="adm-muted adm-small">{APPLICANT_STATUS[result.status]?.explain}</p>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open title="Apply for this job" onClose={onClose} footer={<>
      <button type="button" className="adm-btn" onClick={onClose} disabled={submitting}>Cancel</button>
      <button type="button" className="adm-btn adm-btn-primary" onClick={() => void submit()} disabled={submitting || uploading || resumes.loading}>{submitting ? 'Submitting…' : 'Submit application'}</button>
    </>}>
      <p><strong>{job.title}</strong> · {job.company}</p>
      {resumes.error ? <ErrorBox error={resumes.error} onRetry={resumes.reload} /> : (
        <fieldset className="adm-resume-pick">
          <legend>Choose the resume to send</legend>
          {resumes.loading && !resumes.data && <span className="adm-skel" />}
          {list.map((r, i) => (
            <label key={r.id} className={selected === r.id ? 'is-active' : ''}>
              <input type="radio" name="resume" checked={selected === r.id} onChange={() => setChoice(r.id)} />
              <FileText size={15} />
              <span><strong>{resumeLabel(r)}</strong><span className="adm-muted adm-small">Uploaded {formatDate(r.created_at)}{i === 0 ? ' · newest' : ''}</span></span>
            </label>
          ))}
          <label className={selected === NONE ? 'is-active' : ''}>
            <input type="radio" name="resume" checked={selected === NONE} onChange={() => setChoice(NONE)} />
            <span><strong>Apply without a resume</strong><span className="adm-muted adm-small">The recruiter will only see your profile.</span></span>
          </label>
        </fieldset>
      )}
      <label className="adm-btn adm-btn-sm adm-upload-btn">
        <Upload size={13} /> {uploading ? 'Uploading…' : list.length ? 'Upload a different resume' : 'Upload a resume (PDF, max 10 MB)'}
        <input type="file" accept="application/pdf,.pdf" className="adm-sr-only" disabled={uploading} onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {fileError && <span className="adm-field-error" role="alert">{fileError}</span>}
      <p className="adm-muted adm-small">The selected resume stays attached to this application even if you upload or change resumes later. You can apply to each job once.</p>
    </Modal>
  )
}
