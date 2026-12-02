import { useState } from 'react'
import { Briefcase, Eye, Pencil, PlusCircle, Trash2, Users } from 'lucide-react'
import { useAsync, useDebounced } from '../../dashboard/hooks'
import { cleanSearch, db, embedCount, formatDate, formatSalary, ilikeOr } from '../../dashboard/lib'
import { EmptyState, ErrorBox, FilterSelect, JobStatusBadge, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { useRecruiter } from '../context'
import { STATUS_TRANSITIONS, useJobActions } from '../jobActions'
import type { JobWithCounts } from '../types'

const SORTS: Record<string, { column: string; ascending: boolean; label: string }> = {
  newest: { column: 'created_at', ascending: false, label: 'Newest first' },
  oldest: { column: 'created_at', ascending: true, label: 'Oldest first' },
  deadline: { column: 'deadline', ascending: true, label: 'Deadline soonest' },
  title: { column: 'title', ascending: true, label: 'Title A–Z' },
}

export function JobsPage() {
  const r = useRecruiter()
  const pageSize = r.prefs.pageSize
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const term = useDebounced(search)
  const { busyId, changeStatus, remove } = useJobActions()

  const { data, loading, error, reload } = useAsync(async () => {
    const s = SORTS[sort]
    let q = db().from('jobs').select('*, applications(count)', { count: 'exact' }).eq('recruiter_id', r.me.id)
    if (cleanSearch(term)) q = q.or(ilikeOr(['title', 'company', 'location'], term))
    if (status !== 'all') q = q.eq('status', status)
    const { data: rows, count, error: e } = await q.order(s.column, { ascending: s.ascending, nullsFirst: false }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return { rows: (rows ?? []) as JobWithCounts[], total: count ?? 0 }
  }, [term, status, sort, page, pageSize, r.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }
  const filtered = !!(cleanSearch(term) || status !== 'all')

  return (
    <>
      <PageHeader
        title="My jobs"
        description="Every job you have posted. Only you (and platform admins) can change these listings."
        actions={<button type="button" className="adm-btn adm-btn-primary" onClick={() => r.navigate('post-job')}><PlusCircle size={14} /> Post a job</button>}
      />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search your jobs" value={search} onChange={reset(setSearch)} placeholder="Title, company or location…" />
          <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'all', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'closed', label: 'Closed' }]} />
          <FilterSelect label="Sort" value={sort} onChange={reset(setSort)} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} />
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Job</th><th className="adm-hide-md">Location</th><th className="adm-hide-lg">Salary</th><th className="adm-hide-sm">Deadline</th><th>Status</th><th className="adm-num">Applicants</th><th className="adm-hide-md">Posted</th><th><span className="adm-sr-only">Actions</span></th></tr></thead>
              {loading && !data ? <SkeletonRows cols={8} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((j) => {
                    const apps = embedCount(j.applications)
                    const expired = j.status === 'active' && j.deadline && new Date(`${j.deadline.slice(0, 10)}T23:59:59`) < new Date()
                    return (
                      <tr key={j.id}>
                        <td><button type="button" className="adm-link" onClick={() => r.openJob(j.id)}><strong>{j.title}</strong></button><span className="adm-cell-sub">{j.company}</span></td>
                        <td className="adm-hide-md">{j.location || <span className="adm-muted">—</span>}</td>
                        <td className="adm-hide-lg adm-nowrap">{formatSalary(j.salary_min, j.salary_max)}</td>
                        <td className="adm-hide-sm adm-nowrap">{j.deadline ? formatDate(j.deadline) : <span className="adm-muted">—</span>}{expired && <span className="adm-cell-sub adm-text-warn">Deadline passed</span>}</td>
                        <td><JobStatusBadge status={j.status} /></td>
                        <td className="adm-num">{apps > 0 ? <button type="button" className="adm-link" onClick={() => r.navigate('applicants', { jobId: j.id, jobLabel: j.title })}>{apps}</button> : 0}</td>
                        <td className="adm-hide-md adm-nowrap">{formatDate(j.created_at)}</td>
                        <td>
                          <div className="adm-row-actions">
                            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Preview" aria-label={`Preview ${j.title}`} onClick={() => r.openJob(j.id)}><Eye size={15} /></button>
                            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Edit" aria-label={`Edit ${j.title}`} onClick={() => r.navigate('post-job', { editJobId: j.id })}><Pencil size={15} /></button>
                            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-hide-sm" title="Applicants" aria-label={`Applicants for ${j.title}`} onClick={() => r.navigate('applicants', { jobId: j.id, jobLabel: j.title })}><Users size={15} /></button>
                            {(STATUS_TRANSITIONS[j.status] ?? []).slice(0, 1).map((t) => (
                              <button key={t.to} type="button" className="adm-btn adm-btn-sm adm-hide-sm" disabled={busyId === j.id} onClick={() => void changeStatus(j, t.to, t.label, t.note)}>{t.label}</button>
                            ))}
                            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title={apps > 0 ? 'Jobs with applications cannot be deleted — close them instead' : 'Delete'} aria-label={`Delete ${j.title}`} disabled={busyId === j.id || apps > 0} onClick={() => void remove(j, apps)}><Trash2 size={15} /></button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && (
              filtered
                ? <EmptyState icon={<Briefcase size={20} />} title="No jobs match these filters" />
                : <EmptyState icon={<Briefcase size={20} />} title="No jobs yet" message="Post your first job to start receiving applications." action={<button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => r.navigate('post-job')}><PlusCircle size={13} /> Post a job</button>} />
            )}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
