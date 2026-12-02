import { useState } from 'react'
import { Briefcase } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, embedCount, endOfDayIso, formatDate, formatSalary, ilikeOr, one, startOfDayIso } from '../lib'
import type { CountEmbed, Job, SectionParams } from '../types'
import { DateInput, EmptyState, ErrorBox, FilterChip, FilterSelect, JobStatusBadge, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'

type Row = Job & { recruiter: { id: string; full_name: string | null; company_name: string | null } | null; applications: CountEmbed }

const SORTS: Record<string, { column: string; ascending: boolean; label: string }> = {
  newest: { column: 'created_at', ascending: false, label: 'Newest first' },
  oldest: { column: 'created_at', ascending: true, label: 'Oldest first' },
  deadline: { column: 'deadline', ascending: true, label: 'Deadline soonest' },
  title: { column: 'title', ascending: true, label: 'Title A–Z' },
}

export function JobsPage({ params }: { params: SectionParams }) {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [recruiter, setRecruiter] = useState(params.recruiterId ?? 'all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const term = useDebounced(search)

  const recruiters = useAsync(async () => {
    const { data, error } = await db().from('profiles').select('id, full_name, company_name').eq('role', 'recruiter').order('full_name').limit(500)
    if (error) throw error
    return data ?? []
  }, [])

  const { data, loading, error, reload } = useAsync(async () => {
    const s = SORTS[sort]
    let q = db().from('jobs')
      .select('*, recruiter:profiles!jobs_recruiter_id_fkey(id, full_name, company_name), applications(count)', { count: 'exact' })
    if (cleanSearch(term)) q = q.or(ilikeOr(['title', 'company', 'location'], term))
    if (status !== 'all') q = q.eq('status', status)
    if (recruiter !== 'all') q = q.eq('recruiter_id', recruiter)
    if (from) q = q.gte('created_at', startOfDayIso(from))
    if (to) q = q.lte('created_at', endOfDayIso(to))
    const { data: rows, count, error: e } = await q.order(s.column, { ascending: s.ascending, nullsFirst: false }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return { rows: (rows ?? []).map((r) => ({ ...r, recruiter: one(r.recruiter) })) as Row[], total: count ?? 0 }
  }, [term, status, recruiter, from, to, sort, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }
  const recruiterOptions = [{ value: 'all', label: 'All recruiters' }, ...(recruiters.data ?? []).map((r) => ({ value: r.id as string, label: (r.full_name || r.company_name || 'Unnamed') as string }))]
  if (params.recruiterId && !recruiterOptions.some((o) => o.value === params.recruiterId)) recruiterOptions.push({ value: params.recruiterId, label: params.recruiterLabel ?? 'Selected recruiter' })

  return (
    <>
      <PageHeader title="Job management" description="All job postings on the platform. Statuses follow the database: draft, active and closed." />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search jobs" value={search} onChange={reset(setSearch)} placeholder="Title, company or location…" />
          <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'all', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'closed', label: 'Closed' }]} />
          <FilterSelect label="Recruiter" value={recruiter} onChange={reset(setRecruiter)} options={recruiterOptions} />
          <DateInput label="Created from" value={from} onChange={reset(setFrom)} max={to || undefined} />
          <DateInput label="to" value={to} onChange={reset(setTo)} min={from || undefined} />
          <FilterSelect label="Sort" value={sort} onChange={reset(setSort)} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} />
        </Toolbar>
        {recruiter !== 'all' && params.recruiterId === recruiter && (
          <div className="adm-chips"><FilterChip label={`Recruiter: ${params.recruiterLabel ?? 'selected'}`} onClear={() => reset(setRecruiter)('all')} /></div>
        )}
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>Job</th><th className="adm-hide-md">Recruiter</th><th className="adm-hide-md">Location</th><th className="adm-hide-lg">Salary</th><th className="adm-hide-sm">Deadline</th><th>Status</th><th className="adm-num">Apps</th><th className="adm-hide-sm">Created</th></tr>
              </thead>
              {loading && !data ? <SkeletonRows cols={8} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((j) => (
                    <tr key={j.id} className="adm-row-link" tabIndex={0} onClick={() => admin.openJob(j.id)} onKeyDown={(e) => { if (e.key === 'Enter') admin.openJob(j.id) }}>
                      <td><strong>{j.title}</strong><span className="adm-cell-sub">{j.company}</span></td>
                      <td className="adm-hide-md">
                        {j.recruiter ? <button type="button" className="adm-link" onClick={(e) => { e.stopPropagation(); admin.openUser(j.recruiter!.id) }}>{j.recruiter.full_name || j.recruiter.company_name || 'Recruiter'}</button> : <span className="adm-muted">—</span>}
                      </td>
                      <td className="adm-hide-md">{j.location || <span className="adm-muted">—</span>}</td>
                      <td className="adm-hide-lg adm-nowrap">{formatSalary(j.salary_min, j.salary_max)}</td>
                      <td className="adm-hide-sm adm-nowrap">{j.deadline ? formatDate(j.deadline) : <span className="adm-muted">—</span>}</td>
                      <td><JobStatusBadge status={j.status} /></td>
                      <td className="adm-num">{embedCount(j.applications)}</td>
                      <td className="adm-hide-sm adm-nowrap">{formatDate(j.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && <EmptyState icon={<Briefcase size={20} />} title="No jobs match these filters" />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
