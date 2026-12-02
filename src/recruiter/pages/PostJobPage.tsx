import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Eye, Rocket, Save } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, errorMessage, formatSalary } from '../../dashboard/lib'
import { ErrorBox, JobStatusBadge, LongText, PageHeader, Panel } from '../../dashboard/ui'
import { useRecruiter } from '../context'
import type { Job } from '../types'
import { validateJob, type JobFormValues } from '../workflow'

const empty = (company: string, location: string): JobFormValues => ({
  title: '', company, description: '', location, salaryMin: '', salaryMax: '', deadline: '', status: 'draft',
})

export function PostJobPage({ editJobId }: { editJobId?: string }) {
  const r = useRecruiter()
  const isNew = !editJobId
  const existing = useAsync(async () => {
    if (!editJobId) return null
    const { data, error } = await db().from('jobs').select('*').eq('id', editJobId).eq('recruiter_id', r.me.id).maybeSingle()
    if (error) throw error
    if (!data) throw new Error('This job was not found among your jobs.')
    return data as Job
  }, [editJobId])

  const [values, setValues] = useState<JobFormValues>(() => empty(r.me.company_name ?? '', r.me.company_location ?? ''))
  const [errors, setErrors] = useState<Partial<Record<keyof JobFormValues, string>>>({})
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState(false)

  useEffect(() => {
    const j = existing.data
    if (!j) return
    setValues({
      title: j.title, company: j.company, description: j.description, location: j.location ?? '',
      salaryMin: j.salary_min?.toString() ?? '', salaryMax: j.salary_max?.toString() ?? '',
      deadline: j.deadline?.slice(0, 10) ?? '', status: (['draft', 'active', 'closed'].includes(j.status) ? j.status : 'draft') as JobFormValues['status'],
    })
  }, [existing.data])

  const set = <K extends keyof JobFormValues>(k: K, v: JobFormValues[K]) => { setValues((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })) }

  const save = async (statusOverride?: JobFormValues['status']) => {
    if (saving) return
    const v = { ...values, status: statusOverride ?? values.status }
    const { errors: errs, payload } = validateJob(v, { isNew, originalDeadline: existing.data?.deadline })
    setErrors(errs)
    if (!payload) { r.toast('Please fix the highlighted fields.', 'error'); return }
    setSaving(true)
    try {
      await r.ensureRecruiter()
      const now = new Date().toISOString()
      const result = isNew
        ? await db().from('jobs').insert({ ...payload, recruiter_id: r.me.id, updated_at: now }).select('id').single()
        : await db().from('jobs').update({ ...payload, updated_at: now }).eq('id', editJobId!).eq('recruiter_id', r.me.id).select('id').maybeSingle()
      if (result.error) throw result.error
      if (!result.data) throw new Error('Job not found among your jobs.')
      r.toast(payload.status === 'active' ? (isNew ? 'Job published. Applicants can now apply.' : 'Job saved and live.') : payload.status === 'closed' ? 'Job saved (closed).' : 'Draft saved. Publish it when you are ready.', 'success')
      r.notifyChanged()
      r.navigate('jobs')
    } catch (e) {
      r.toast(`Could not save the job: ${errorMessage(e)}`, 'error')
    } finally { setSaving(false) }
  }

  const onSubmit = (e: FormEvent) => { e.preventDefault(); void save() }
  const err = (k: keyof JobFormValues) => errors[k] ? <span className="adm-field-error" role="alert">{errors[k]}</span> : null
  const today = new Date()
  const minDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

  if (existing.error) return <><PageHeader title="Edit job" /><ErrorBox error={existing.error} onRetry={existing.reload} /></>
  if (!isNew && existing.loading) return <><PageHeader title="Edit job" /><Panel><div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /></div></Panel></>

  return (
    <>
      <PageHeader
        title={isNew ? 'Post a job' : 'Edit job'}
        description={isNew ? 'Save as a draft to finish later, or publish to start receiving applications.' : `Editing “${existing.data?.title}”. Changes are visible to applicants immediately if the job is active.`}
        actions={<button type="button" className="adm-btn" onClick={() => r.navigate('jobs')}><ArrowLeft size={14} /> My jobs</button>}
      />
      <div className="adm-grid-2 adm-grid-2-wide">
        <Panel title="Job details">
          <form className="adm-form" onSubmit={onSubmit} noValidate>
            <div className="adm-form-grid">
              <label className="adm-field adm-field-full"><span>Job title *</span><input value={values.title} onChange={(e) => set('title', e.target.value)} maxLength={150} placeholder="e.g. Frontend Developer" aria-invalid={!!errors.title} />{err('title')}</label>
              <label className="adm-field"><span>Company *</span><input value={values.company} onChange={(e) => set('company', e.target.value)} maxLength={150} aria-invalid={!!errors.company} />{err('company')}</label>
              <label className="adm-field"><span>Location</span><input value={values.location} onChange={(e) => set('location', e.target.value)} maxLength={150} placeholder="Dhaka / Remote" aria-invalid={!!errors.location} />{err('location')}</label>
              <label className="adm-field"><span>Minimum salary</span><input type="number" inputMode="numeric" min="0" step="any" value={values.salaryMin} onChange={(e) => set('salaryMin', e.target.value)} aria-invalid={!!errors.salaryMin} />{err('salaryMin')}</label>
              <label className="adm-field"><span>Maximum salary</span><input type="number" inputMode="numeric" min="0" step="any" value={values.salaryMax} onChange={(e) => set('salaryMax', e.target.value)} aria-invalid={!!errors.salaryMax} />{err('salaryMax')}</label>
              <label className="adm-field"><span>Application deadline</span><input type="date" min={isNew ? minDate : undefined} value={values.deadline} onChange={(e) => set('deadline', e.target.value)} aria-invalid={!!errors.deadline} />{err('deadline')}</label>
              {!isNew && (
                <label className="adm-field"><span>Status</span>
                  <select value={values.status} onChange={(e) => set('status', e.target.value as JobFormValues['status'])} aria-invalid={!!errors.status}>
                    <option value="draft">Draft (hidden)</option><option value="active">Active (live)</option><option value="closed">Closed</option>
                  </select>{err('status')}
                </label>
              )}
              <label className="adm-field adm-field-full"><span>Job description * <span className="adm-muted">({values.description.trim().length.toLocaleString()} characters)</span></span>
                <textarea rows={12} value={values.description} onChange={(e) => set('description', e.target.value)} maxLength={20000} placeholder="Responsibilities, requirements, benefits and how to apply." aria-invalid={!!errors.description} />{err('description')}
              </label>
            </div>
            <div className="adm-btn-row">
              {isNew ? (
                <>
                  <button type="button" className="adm-btn adm-btn-primary" disabled={saving} onClick={() => void save('active')}><Rocket size={14} /> {saving ? 'Saving…' : 'Publish job'}</button>
                  <button type="button" className="adm-btn" disabled={saving} onClick={() => void save('draft')}><Save size={14} /> Save as draft</button>
                </>
              ) : (
                <button type="submit" className="adm-btn adm-btn-primary" disabled={saving}><Save size={14} /> {saving ? 'Saving…' : 'Save changes'}</button>
              )}
              <button type="button" className="adm-btn adm-only-mobile" onClick={() => setPreview((p) => !p)}><Eye size={14} /> {preview ? 'Hide preview' : 'Preview'}</button>
              <button type="button" className="adm-btn adm-btn-ghost" disabled={saving} onClick={() => r.navigate('jobs')}>Cancel</button>
            </div>
          </form>
        </Panel>
        <Panel title={<><Eye size={15} /> Preview</>} className={`adm-job-preview ${preview ? 'is-open' : ''}`}>
          <div className="adm-preview-card">
            <div className="adm-inline-badges"><JobStatusBadge status={isNew ? 'draft' : values.status} /></div>
            <h3>{values.title.trim() || 'Job title'}</h3>
            <p className="adm-muted">{values.company.trim() || 'Company'} · {values.location.trim() || 'Location not specified'}</p>
            <p className="adm-small"><strong>Salary:</strong> {formatSalary(values.salaryMin ? Number(values.salaryMin) : null, values.salaryMax ? Number(values.salaryMax) : null)}{values.deadline && <> · <strong>Apply by:</strong> {new Date(`${values.deadline}T00:00:00`).toLocaleDateString()}</>}</p>
            <LongText value={values.description.trim() || null} />
          </div>
        </Panel>
      </div>
    </>
  )
}
