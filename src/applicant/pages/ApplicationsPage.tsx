import { useState } from 'react'
import { ClipboardList, FileText, FileX } from 'lucide-react'
import { useAsync, useDebounced } from '../../dashboard/hooks'
import { cleanSearch, db, endOfDayIso, formatDate, one, startOfDayIso } from '../../dashboard/lib'
import { Avatar, DateInput, EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { ApplicantStatusBadge, APPLICANT_STATUS, fetchCompanies, resumeLabel } from '../api'
import type { ResumeRow } from '../types'
import { ApplicationProgressMini } from '../ApplicationProgress'

type Row = {
  id: string
  status: string
  applied_at: string
  resume_id: string | null
  job: { id: string; title: string; company: string; recruiter_id: string } | null
  resume: Pick<ResumeRow, 'id' | 'file_name' | 'display_name'> | null
}

export function ApplicationsPage() {
  const a = useApplicant()
  const pageSize = a.prefs.pageSize
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const term = useDebounced(search)

  const { data, loading, error, reload } = useAsync(async () => {
    const t = cleanSearch(term)
    let q = db().from('applications').select(
      `id, status, applied_at, resume_id, job:jobs${t ? '!inner' : ''}(id, title, company, recruiter_id), resume:resumes(id, file_name, display_name)`,
      { count: 'exact' },
    ).eq('employee_id', a.me.id)
    if (status !== 'all') q = q.eq('status', status)
    if (t) q = q.or(`title.ilike.%${t}%,company.ilike.%${t}%`, { referencedTable: 'job' })
    if (from) q = q.gte('applied_at', startOfDayIso(from))
    if (to) q = q.lte('applied_at', endOfDayIso(to))
    const { data: rows, count, error: e } = await q.order('applied_at', { ascending: sort === 'oldest' }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    const list = (rows ?? []).map((r) => ({ ...r, job: one(r.job), resume: one(r.resume) })) as Row[]
    const companies = await fetchCompanies(list.map((r) => r.job?.recruiter_id).filter(Boolean) as string[])
    return { rows: list, total: count ?? 0, companies }
  }, [term, status, from, to, sort, page, pageSize, a.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  return (
    <>
      <PageHeader title="My applications" description="Every job you have applied to, with the status your recruiter has saved. Click a row for details, interviews and updates." />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search by job title or company" value={search} onChange={reset(setSearch)} placeholder="Job title or company…" />
          <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'all', label: 'All statuses' }, ...Object.entries(APPLICANT_STATUS).map(([value, m]) => ({ value, label: m.label }))]} />
          <DateInput label="Applied from" value={from} onChange={reset(setFrom)} max={to || undefined} />
          <DateInput label="to" value={to} onChange={reset(setTo)} min={from || undefined} />
          <FilterSelect label="Sort" value={sort} onChange={reset(setSort)} options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Job</th><th className="adm-hide-sm">Applied</th><th>Status</th><th className="adm-hide-md">Resume sent</th></tr></thead>
              {loading && !data ? <SkeletonRows cols={4} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((r) => {
                    const company = r.job ? data?.companies.get(r.job.recruiter_id) : undefined
                    return (
                      <tr key={r.id} className="adm-row-link" tabIndex={0} onClick={() => a.openApplication(r.id)} onKeyDown={(e) => { if (e.key === 'Enter') a.openApplication(r.id) }}>
                        <td>
                          <div className="adm-cell-user">
                            <Avatar name={company?.company_name || r.job?.company} url={company?.company_logo_url} size={30} />
                            <div><strong>{r.job?.title ?? 'Job no longer available'}</strong><span className="adm-cell-sub">{r.job?.company}</span><span className="adm-cell-sub adm-only-sm">Applied {formatDate(r.applied_at)}</span></div>
                          </div>
                        </td>
                        <td className="adm-hide-sm adm-nowrap">{formatDate(r.applied_at)}</td>
                        <td><ApplicantStatusBadge status={r.status} /><ApplicationProgressMini status={r.status} /></td>
                        <td className="adm-hide-md">
                          {r.resume ? <span className="adm-resume-yes"><FileText size={14} /> <span className="adm-ellipsis">{resumeLabel(r.resume)}</span></span>
                            : <span className="adm-muted"><FileX size={14} className="adm-inline-icon" />{r.resume_id ? 'Unavailable' : 'None attached'}</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && (
              <EmptyState icon={<ClipboardList size={20} />} title={term || status !== 'all' || from || to ? 'No applications match these filters' : "You haven't applied to any jobs yet"}
                action={<button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => a.navigate('jobs')}>Browse jobs</button>} />
            )}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
