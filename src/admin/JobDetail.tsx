import { useState, type FormEvent, type ReactNode } from 'react'
import { Archive, ClipboardList, Pencil, Rocket, RotateCcw, Trash2 } from 'lucide-react'
import { useAdmin, useAsync } from './hooks'
import { db, errorMessage, formatDate, formatDateTime, formatSalary, one } from './lib'
import type { Job, JobStatus } from './types'
import { DetailGrid, Drawer, ErrorBox, JobStatusBadge, LongText } from '../dashboard/ui'
import { ApplicationStatusBadge } from '../dashboard/status'

type Detail = {
  job: Job
  recruiter: { id: string; full_name: string | null; company_name: string | null } | null
  applicationCount: number
  savedCount: number
  recent: { id: string; status: string | null; applied_at: string; applicant: { id: string; full_name: string | null } | null }[]
}

async function loadJob(id: string): Promise<Detail> {
  const client = db()
  const { data, error } = await client
    .from('jobs')
    .select('*, recruiter:profiles!jobs_recruiter_id_fkey(id, full_name, company_name)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This job no longer exists or you are not authorized to view it.')
  const [apps, saved] = await Promise.all([
    client.from('applications').select('id, status, applied_at, applicant:profiles(id, full_name)', { count: 'exact' }).eq('job_id', id).order('applied_at', { ascending: false }).limit(8),
    client.from('saved_jobs').select('job_id', { count: 'exact', head: true }).eq('job_id', id),
  ])
  if (apps.error) throw apps.error
  if (saved.error) throw saved.error
  const { recruiter, ...job } = data as Job & { recruiter: unknown }
  return {
    job: job as Job,
    recruiter: one(recruiter as Detail['recruiter'] | Detail['recruiter'][]),
    applicationCount: apps.count ?? 0,
    savedCount: saved.count ?? 0,
    recent: (apps.data ?? []).map((a) => ({ ...a, applicant: one(a.applicant) })) as Detail['recent'],
  }
}

const STATUS_ACTIONS: Record<string, { to: JobStatus; label: string; icon: ReactNode; note: string }[]> = {
  draft: [{ to: 'active', label: 'Publish', icon: <Rocket size={14} />, note: 'The job becomes visible to applicants and accepts applications.' }],
  active: [
    { to: 'closed', label: 'Close job', icon: <Archive size={14} />, note: 'The job is hidden from public listings and stops accepting new applications. Existing applications are kept and remain visible to the recruiter.' },
    { to: 'draft', label: 'Move to draft', icon: <RotateCcw size={14} />, note: 'The job is hidden from public listings. Existing applications are kept.' },
  ],
  closed: [{ to: 'active', label: 'Reopen', icon: <RotateCcw size={14} />, note: 'The job becomes visible again and accepts new applications.' }],
}

export function JobDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const admin = useAdmin()
  const { data, loading, error, reload } = useAsync(() => loadJob(id), [id, admin.refreshKey])
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const job = data?.job

  const done = (message: string) => { admin.toast(message, 'success'); admin.notifyChanged(); reload() }

  const setStatus = async (to: JobStatus, label: string, note: string) => {
    if (!job) return
    const { confirmed } = await admin.confirm({ title: `${label}: ${job.title}`, message: note, confirmLabel: label, danger: to === 'closed' })
    if (!confirmed) return
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const { data: saved, error: e } = await db().from('jobs').update({ status: to, updated_at: new Date().toISOString() }).eq('id', job.id).select('id').maybeSingle()
      if (e) throw e
      if (!saved) throw new Error('The update was not permitted. Check that the admin migration is applied.')
      done(`Job status changed to ${to}.`)
    } catch (err) {
      admin.toast(`Could not change status: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!job) return
    const f = new FormData(e.currentTarget)
    const text = (k: string) => String(f.get(k) ?? '').trim()
    const num = (k: string) => { const v = text(k); return v === '' ? null : Number(v) }
    const title = text('title'); const company = text('company'); const description = text('description')
    const salaryMin = num('salary_min'); const salaryMax = num('salary_max')
    const status = text('status')
    if (!title || !company || !description) { admin.toast('Title, company and description are required.', 'error'); return }
    if (title.length > 200 || company.length > 200 || description.length > 20000) { admin.toast('One of the fields is too long.', 'error'); return }
    if ([salaryMin, salaryMax].some((n) => n !== null && (!Number.isFinite(n) || n < 0))) { admin.toast('Salaries must be non-negative numbers.', 'error'); return }
    if (salaryMin !== null && salaryMax !== null && salaryMax < salaryMin) { admin.toast('Maximum salary cannot be lower than minimum salary.', 'error'); return }
    if (!['draft', 'active', 'closed'].includes(status)) { admin.toast('Invalid status.', 'error'); return }
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const { data: saved, error: err } = await db().from('jobs').update({
        title, company, description,
        location: text('location') || null,
        salary_min: salaryMin, salary_max: salaryMax,
        deadline: text('deadline') || null,
        status,
        updated_at: new Date().toISOString(),
      }).eq('id', job.id).select('id').maybeSingle()
      if (err) throw err
      if (!saved) throw new Error('The update was not permitted.')
      setEditing(false)
      done('Job updated.')
    } catch (err) {
      admin.toast(`Could not save job: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  const remove = async () => {
    if (!job || !data) return
    if (data.applicationCount > 0) {
      admin.toast(`This job has ${data.applicationCount} application(s). Close it instead so the application history is preserved.`, 'info')
      return
    }
    const { confirmed } = await admin.confirm({
      title: 'Delete job permanently',
      message: `Delete “${job.title}”? It has no applications. ${data.savedCount > 0 ? `${data.savedCount} applicant bookmark(s) of this job will also be removed. ` : ''}This cannot be undone.`,
      confirmLabel: 'Delete job',
      danger: true,
      requireText: 'DELETE',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const { error: err } = await db().rpc('admin_delete_job', { p_job_id: job.id })
      if (err) throw err
      admin.toast('Job deleted.', 'success')
      admin.notifyChanged()
      onClose()
    } catch (err) {
      admin.toast(`Could not delete job: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  return (
    <Drawer open onClose={onClose} title={job?.title ?? 'Job details'} subtitle={job && <span className="adm-inline-badges"><JobStatusBadge status={job.status} /> <span>{job.company}</span></span>}>
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /><span className="adm-skel" /></div>}
      {job && data && !editing && (
        <>
          <DetailGrid items={[
            ['Recruiter', data.recruiter ? <button type="button" className="adm-link" onClick={() => admin.openUser(data.recruiter!.id)}>{data.recruiter.full_name || data.recruiter.company_name || 'Recruiter'}</button> : null],
            ['Location', job.location],
            ['Salary', formatSalary(job.salary_min, job.salary_max)],
            ['Deadline', job.deadline ? formatDate(job.deadline) : null],
            ['Created', formatDateTime(job.created_at)],
            ['Updated', formatDateTime(job.updated_at)],
            ['Applications', data.applicationCount.toLocaleString()],
            ['Saved by', `${data.savedCount.toLocaleString()} applicant(s)`],
          ]} />
          <h3 className="adm-h3">Description</h3>
          <LongText value={job.description} />

          <div className="adm-section-row">
            <h3 className="adm-h3"><ClipboardList size={15} /> Recent applications</h3>
            {data.applicationCount > 0 && <button type="button" className="adm-link" onClick={() => admin.navigate('applications', { jobId: job.id, jobLabel: job.title })}>View all {data.applicationCount}</button>}
          </div>
          {data.recent.length === 0 ? <p className="adm-muted adm-small">No applications yet.</p> : (
            <ul className="adm-mini-list">
              {data.recent.map((a) => (
                <li key={a.id}>
                  {a.applicant ? <button type="button" className="adm-link" onClick={() => admin.openUser(a.applicant!.id)}>{a.applicant.full_name || 'Applicant'}</button> : <span className="adm-muted">Applicant unavailable</span>}
                  <span className="adm-mini-meta"><ApplicationStatusBadge status={a.status} /> {formatDate(a.applied_at)}</span>
                </li>
              ))}
            </ul>
          )}

          <section className="adm-danger-zone">
            <h3 className="adm-h3">Moderation</h3>
            <div className="adm-btn-row">
              {(STATUS_ACTIONS[job.status] ?? []).map((a) => (
                <button key={a.to} type="button" className={`adm-btn ${a.to === 'active' ? 'adm-btn-primary' : ''}`} disabled={busy} onClick={() => void setStatus(a.to, a.label, a.note)}>{a.icon} {a.label}</button>
              ))}
              <button type="button" className="adm-btn" disabled={busy} onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
              <button type="button" className="adm-btn adm-btn-danger" disabled={busy || data.applicationCount > 0} onClick={() => void remove()}><Trash2 size={14} /> Delete</button>
            </div>
            {data.applicationCount > 0 && <p className="adm-muted adm-small">Deletion is disabled because this job has applications. Close the job instead — applications stay intact.</p>}
          </section>
        </>
      )}
      {job && editing && (
        <form className="adm-form" onSubmit={save}>
          <div className="adm-form-grid">
            <label className="adm-field adm-field-full"><span>Job title *</span><input name="title" defaultValue={job.title} required maxLength={200} /></label>
            <label className="adm-field"><span>Company *</span><input name="company" defaultValue={job.company} required maxLength={200} /></label>
            <label className="adm-field"><span>Location</span><input name="location" defaultValue={job.location ?? ''} maxLength={200} /></label>
            <label className="adm-field"><span>Minimum salary</span><input name="salary_min" type="number" min="0" step="any" defaultValue={job.salary_min ?? ''} /></label>
            <label className="adm-field"><span>Maximum salary</span><input name="salary_max" type="number" min="0" step="any" defaultValue={job.salary_max ?? ''} /></label>
            <label className="adm-field"><span>Deadline</span><input name="deadline" type="date" defaultValue={job.deadline?.slice(0, 10) ?? ''} /></label>
            <label className="adm-field"><span>Status</span>
              <select name="status" defaultValue={['draft', 'active', 'closed'].includes(job.status) ? job.status : 'draft'}>
                <option value="draft">Draft</option><option value="active">Active</option><option value="closed">Closed</option>
              </select>
            </label>
            <label className="adm-field adm-field-full"><span>Description *</span><textarea name="description" rows={8} defaultValue={job.description} required maxLength={20000} /></label>
          </div>
          <div className="adm-btn-row">
            <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            <button type="button" className="adm-btn" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
          </div>
        </form>
      )}
    </Drawer>
  )
}
