import { useRef, useState } from 'react'
import { Download, Eye, FileText, Loader2, Lock, Pencil, Trash2, Upload } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, errorMessage, formatDate, openResumeFile } from '../../dashboard/lib'
import { Badge, EmptyState, ErrorBox, PageHeader, Panel } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { deleteResume, resumeLabel, uploadResume, validateResumeFile } from '../api'
import type { ResumeRow } from '../types'

type Row = ResumeRow & { applications: { count: number }[] | null }

export function ResumesPage() {
  const a = useApplicant()
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [fileError, setFileError] = useState('')

  const { data, loading, error, reload } = useAsync(async () => {
    const { data: rows, error: e } = await db().from('resumes').select('*, applications(count)').eq('employee_id', a.me.id).order('created_at', { ascending: false })
    if (e) throw e
    return (rows ?? []) as Row[]
  }, [a.refreshKey])

  const used = (r: Row) => (Array.isArray(r.applications) ? Number(r.applications[0]?.count ?? 0) : 0)

  const onFile = async (file: File | undefined) => {
    const problem = validateResumeFile(file)
    setFileError(problem ?? '')
    if (problem || !file) return
    setUploading(true)
    try {
      await a.ensureApplicant()
      await uploadResume(file, a.me.id)
      a.toast('Resume uploaded. It will be pre-selected for your next application.', 'success')
      a.notifyChanged()
    } catch (e) {
      setFileError(errorMessage(e))
    } finally { setUploading(false) }
  }

  const open = async (r: Row, download: boolean) => {
    setBusyId(r.id)
    try { await openResumeFile(r, { download }) } catch (e) { a.toast(errorMessage(e), 'error') } finally { setBusyId(null) }
  }

  const rename = async (r: Row) => {
    const { confirmed, input } = await a.confirm({ title: 'Rename resume', message: `Choose a name to help you recognise “${r.file_name}” (for example “Frontend CV”). Leave empty to use the file name.`, confirmLabel: 'Save name', inputLabel: 'Display name (max 80 characters)' })
    if (!confirmed) return
    setBusyId(r.id)
    try {
      const { error: e } = await db().rpc('applicant_rename_resume', { p_resume_id: r.id, p_display_name: input })
      if (e) throw e
      a.toast('Resume renamed.', 'success')
      reload()
    } catch (e) {
      a.toast(`Could not rename: ${errorMessage(e)}`, 'error')
    } finally { setBusyId(null) }
  }

  const remove = async (r: Row) => {
    const { confirmed } = await a.confirm({ title: 'Delete resume', message: `Permanently delete “${resumeLabel(r)}”? This cannot be undone.`, confirmLabel: 'Delete', danger: true })
    if (!confirmed) return
    setBusyId(r.id)
    try {
      await a.ensureApplicant()
      await deleteResume(r, a.me.id)
      a.toast('Resume deleted.', 'success')
      a.notifyChanged()
    } catch (e) {
      a.toast(`Could not delete: ${errorMessage(e)}`, 'error')
    } finally { setBusyId(null) }
  }

  const list = data ?? []

  return (
    <>
      <PageHeader title="My resumes" description="PDF resumes stored privately in your account. Only you — and recruiters for jobs you applied to with that resume — can open them." />
      <Panel title="Upload" actions={<span className="adm-muted adm-small">PDF · max 10 MB</span>}>
        <div className="adm-upload-zone">
          <Upload size={20} aria-hidden="true" />
          <div>
            <strong>{list.length ? 'Add a new or updated resume' : 'Upload your first resume'}</strong>
            <span className="adm-muted adm-small">Your newest resume is pre-selected when you apply. Older resumes are kept, so applications you already sent keep the exact file you submitted.</span>
          </div>
          <button type="button" className="adm-btn adm-btn-primary" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? <><Loader2 size={14} className="adm-spin" /> Uploading…</> : <><Upload size={14} /> {list.length ? 'Upload resume' : 'Upload resume'}</>}
          </button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="adm-sr-only" aria-label="Choose a PDF resume" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
        </div>
        {fileError && <span className="adm-field-error" role="alert">{fileError}</span>}
      </Panel>

      <Panel title={`Your resumes (${list.length})`} flush>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div>
          : loading && !data ? <div className="adm-pad"><span className="adm-skel" /></div>
          : list.length === 0 ? <EmptyState icon={<FileText size={20} />} title="No resume yet" message="Upload a PDF resume so you can attach it when you apply." action={<button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => fileRef.current?.click()}><Upload size={13} /> Upload resume</button>} />
          : (
            <ul className="adm-resume-list">
              {list.map((r, i) => {
                const n = used(r)
                return (
                  <li key={r.id}>
                    <FileText size={20} aria-hidden="true" />
                    <div className="adm-resume-info">
                      <strong className="adm-ellipsis">{resumeLabel(r)}</strong>
                      <span className="adm-muted adm-small">{r.display_name ? `${r.file_name} · ` : ''}Uploaded {formatDate(r.created_at)}</span>
                      <span className="adm-inline-badges">
                        {i === 0 && <Badge tone="green">Newest · used by default</Badge>}
                        {n > 0 && <Badge tone="blue"><Lock size={10} />&nbsp;Sent with {n} application{n === 1 ? '' : 's'}</Badge>}
                      </span>
                    </div>
                    <div className="adm-row-actions">
                      <button type="button" className="adm-btn adm-btn-sm" disabled={busyId === r.id} onClick={() => void open(r, false)}><Eye size={13} /> <span className="adm-hide-sm">View</span></button>
                      <button type="button" className="adm-btn adm-btn-sm" disabled={busyId === r.id} onClick={() => void open(r, true)}><Download size={13} /> <span className="adm-hide-sm">Download</span></button>
                      <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Rename" aria-label={`Rename ${resumeLabel(r)}`} disabled={busyId === r.id} onClick={() => void rename(r)}><Pencil size={14} /></button>
                      <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title={n > 0 ? 'Kept because it was sent with an application' : 'Delete'} aria-label={`Delete ${resumeLabel(r)}`} disabled={busyId === r.id || n > 0} onClick={() => void remove(r)}><Trash2 size={14} /></button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
      </Panel>
      <p className="adm-muted adm-small adm-footnote">To update your resume, upload the new version — it becomes your default. Resumes already sent with an application can't be deleted, so recruiters always see what you actually submitted.</p>
    </>
  )
}
