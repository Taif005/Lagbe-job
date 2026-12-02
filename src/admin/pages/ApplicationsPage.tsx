import { useState } from 'react'
import { ClipboardList, FileText } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, endOfDayIso, errorMessage, formatDate, formatDateTime, one, openResumeFile, startOfDayIso } from '../lib'
import type { SectionParams } from '../types'
import { AppStatusBadge, DateInput, DetailGrid, EmptyState, ErrorBox, FilterChip, FilterSelect, Modal, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'

type Recruiter = { id: string; full_name: string | null; company_name: string | null }

type Row = {
  id: string
  status: string | null
  applied_at: string
  job_id: string
  employee_id: string
  resume_id: string | null
  job: { id: string; title: string; company: string; recruiter_id: string; recruiter: Recruiter | null } | null
  applicant: { id: string; full_name: string | null } | null
  resume: { id: string; file_name: string } | null
}

export function ApplicationsPage({ params }: { params: SectionParams }) {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [filters, setFilters] = useState<SectionParams>(params)
  const [jobTerm, setJobTerm] = useState('')
  const [applicantTerm, setApplicantTerm] = useState('')
  const [status, setStatus] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [asc, setAsc] = useState(false)
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Row | null>(null)
  const [opening, setOpening] = useState<string | null>(null)
  const jobQ = useDebounced(jobTerm)
  const applicantQ = useDebounced(applicantTerm)

  const statuses = useAsync(async () => {
    const { data, error } = await db().rpc('admin_application_statuses')
    if (error) throw error
    return (data ?? []) as string[]
  }, [])

  const { data, loading, error, reload } = useAsync(async () => {
    const jobInner = cleanSearch(jobQ) || filters.recruiterId ? '!inner' : ''
    const applicantInner = cleanSearch(applicantQ) ? '!inner' : ''
    let q = db().from('applications').select(
      `id, status, applied_at, job_id, employee_id, resume_id,
       job:jobs${jobInner}(id, title, company, recruiter_id, recruiter:profiles!jobs_recruiter_id_fkey(id, full_name, company_name)),
       applicant:profiles${applicantInner}(id, full_name),
       resume:resumes(id, file_name)`,
      { count: 'exact' },
    )
    if (filters.jobId) q = q.eq('job_id', filters.jobId)
    if (filters.employeeId) q = q.eq('employee_id', filters.employeeId)
    if (filters.resumeId) q = q.eq('resume_id', filters.resumeId)
    if (filters.recruiterId) q = q.eq('job.recruiter_id', filters.recruiterId)
    if (cleanSearch(jobQ)) q = q.ilike('job.title', `%${cleanSearch(jobQ)}%`)
    if (cleanSearch(applicantQ)) q = q.ilike('applicant.full_name', `%${cleanSearch(applicantQ)}%`)
    if (status !== 'all') q = q.eq('status', status)
    if (from) q = q.gte('applied_at', startOfDayIso(from))
    if (to) q = q.lte('applied_at', endOfDayIso(to))
    const { data: rows, count, error: e } = await q.order('applied_at', { ascending: asc }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    const mapped = (rows ?? []).map((r) => {
      const job = one(r.job as unknown as Row['job'] | Row['job'][])
      return {
        ...r,
        job: job ? { ...job, recruiter: one(job.recruiter as unknown as Recruiter | Recruiter[] | null) } : null,
        applicant: one(r.applicant as unknown as Row['applicant'] | Row['applicant'][]),
        resume: one(r.resume as unknown as Row['resume'] | Row['resume'][]),
      }
    }) as Row[]
    return { rows: mapped, total: count ?? 0 }
  }, [filters, jobQ, applicantQ, status, from, to, asc, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }
  const clearParam = (key: keyof SectionParams, labelKey: keyof SectionParams) => { setFilters((f) => ({ ...f, [key]: undefined, [labelKey]: undefined })); setPage(0) }

  const viewResume = async (id: string) => {
    setOpening(id)
    try { await openResumeFile({ id }) } catch (e) { admin.toast(errorMessage(e), 'error') } finally { setOpening(null) }
  }

  const statusOptions = [{ value: 'all', label: 'All statuses' }, ...(statuses.data ?? []).map((s) => ({ value: s, label: s }))]

  return (
    <>
      <PageHeader title="Application management" description="Every application across all jobs. Read-only for admins so recruiter workflows are not disturbed." />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search by job title" value={jobTerm} onChange={reset(setJobTerm)} placeholder="Job title…" />
          <SearchBox label="Search by applicant name" value={applicantTerm} onChange={reset(setApplicantTerm)} placeholder="Applicant name…" />
          <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={statusOptions} />
          <DateInput label="Applied from" value={from} onChange={reset(setFrom)} max={to || undefined} />
          <DateInput label="to" value={to} onChange={reset(setTo)} min={from || undefined} />
          <FilterSelect label="Sort" value={asc ? 'oldest' : 'newest'} onChange={(v) => reset(setAsc)(v === 'oldest')} options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
        </Toolbar>
        {(filters.jobId || filters.employeeId || filters.recruiterId || filters.resumeId) && (
          <div className="adm-chips">
            {filters.jobId && <FilterChip label={`Job: ${filters.jobLabel ?? 'selected'}`} onClear={() => clearParam('jobId', 'jobLabel')} />}
            {filters.employeeId && <FilterChip label={`Applicant: ${filters.employeeLabel ?? 'selected'}`} onClear={() => clearParam('employeeId', 'employeeLabel')} />}
            {filters.recruiterId && <FilterChip label={`Recruiter: ${filters.recruiterLabel ?? 'selected'}`} onClear={() => clearParam('recruiterId', 'recruiterLabel')} />}
            {filters.resumeId && <FilterChip label={`Resume: ${filters.resumeLabel ?? 'selected'}`} onClear={() => clearParam('resumeId', 'resumeLabel')} />}
          </div>
        )}
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th className="adm-hide-lg">ID</th><th>Applicant</th><th>Job</th><th className="adm-hide-md">Recruiter / company</th><th className="adm-hide-sm">Applied</th><th>Status</th><th className="adm-hide-sm">Resume</th></tr>
              </thead>
              {loading && !data ? <SkeletonRows cols={7} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((a) => (
                    <tr key={a.id} className="adm-row-link" tabIndex={0} onClick={() => setSelected(a)} onKeyDown={(e) => { if (e.key === 'Enter') setSelected(a) }}>
                      <td className="adm-hide-lg"><code className="adm-code">{a.id.slice(0, 8)}</code></td>
                      <td>{a.applicant ? <button type="button" className="adm-link" onClick={(e) => { e.stopPropagation(); admin.openUser(a.applicant!.id) }}>{a.applicant.full_name || 'Applicant'}</button> : <span className="adm-muted">Unavailable</span>}</td>
                      <td>{a.job ? <button type="button" className="adm-link" onClick={(e) => { e.stopPropagation(); admin.openJob(a.job!.id) }}>{a.job.title}</button> : <span className="adm-muted">Unavailable</span>}</td>
                      <td className="adm-hide-md">
                        {a.job?.recruiter ? <button type="button" className="adm-link" onClick={(e) => { e.stopPropagation(); admin.openUser(a.job!.recruiter!.id) }}>{a.job.recruiter.full_name || 'Recruiter'}</button> : <span className="adm-muted">—</span>}
                        <span className="adm-cell-sub">{a.job?.company}</span>
                      </td>
                      <td className="adm-hide-sm adm-nowrap">{formatDate(a.applied_at)}</td>
                      <td><AppStatusBadge status={a.status} /></td>
                      <td className="adm-hide-sm">
                        {a.resume ? <button type="button" className="adm-link" disabled={opening === a.resume.id} onClick={(e) => { e.stopPropagation(); void viewResume(a.resume!.id) }}><FileText size={13} /> {opening === a.resume.id ? 'Opening…' : 'View'}</button> : <span className="adm-muted">None</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && <EmptyState icon={<ClipboardList size={20} />} title="No applications match these filters" />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>

      <Modal open={!!selected} title="Application details" onClose={() => setSelected(null)}>
        {selected && (
          <>
            <DetailGrid items={[
              ['Application ID', <code className="adm-code">{selected.id}</code>],
              ['Status', <AppStatusBadge status={selected.status} />],
              ['Applied', formatDateTime(selected.applied_at)],
              ['Applicant', selected.applicant ? <button type="button" className="adm-link" onClick={() => { setSelected(null); admin.openUser(selected.applicant!.id) }}>{selected.applicant.full_name || 'Applicant'}</button> : null],
              ['Job', selected.job ? <button type="button" className="adm-link" onClick={() => { setSelected(null); admin.openJob(selected.job!.id) }}>{selected.job.title}</button> : null],
              ['Company', selected.job?.company],
              ['Recruiter', selected.job?.recruiter ? <button type="button" className="adm-link" onClick={() => { setSelected(null); admin.openUser(selected.job!.recruiter!.id) }}>{selected.job.recruiter.full_name || 'Recruiter'}</button> : null],
              ['Resume', selected.resume ? <button type="button" className="adm-link" onClick={() => void viewResume(selected.resume!.id)}>{selected.resume.file_name}</button> : 'No resume attached'],
            ]} />
            <p className="adm-muted adm-small">Application status is managed by the recruiter. Admins can review but not change it here.</p>
          </>
        )}
      </Modal>
    </>
  )
}
