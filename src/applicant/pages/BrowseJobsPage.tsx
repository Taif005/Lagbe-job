import { useState } from 'react'
import { Briefcase } from 'lucide-react'
import { useAsync, useDebounced } from '../../dashboard/hooks'
import { cleanSearch, daysAgo, db, ilikeOr, startOfDayIso } from '../../dashboard/lib'
import { EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SearchBox, Toolbar } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { fetchCompanies, JOB_COLUMNS } from '../api'
import { JobCard } from '../JobCard'
import type { PublicJob } from '../types'

const SORTS: Record<string, { column: string; ascending: boolean; label: string }> = {
  newest: { column: 'created_at', ascending: false, label: 'Newest first' },
  deadline: { column: 'deadline', ascending: true, label: 'Deadline soonest' },
  salary: { column: 'salary_max', ascending: false, label: 'Highest salary' },
}

export function BrowseJobsPage({ initialSearch }: { initialSearch?: string }) {
  const a = useApplicant()
  const pageSize = a.prefs.pageSize
  const [search, setSearch] = useState(initialSearch ?? '')
  const [location, setLocation] = useState('')
  const [minSalary, setMinSalary] = useState('any')
  const [posted, setPosted] = useState('any')
  const [hideApplied, setHideApplied] = useState(false)
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const term = useDebounced(search)
  const loc = useDebounced(location)

  const { data, loading, error, reload } = useAsync(async () => {
    const s = SORTS[sort]
    const today = new Date().toISOString().slice(0, 10)
    // Only jobs open for applications: active and deadline not passed.
    let q = db().from('jobs').select(JOB_COLUMNS, { count: 'exact' }).eq('status', 'active').or(`deadline.is.null,deadline.gte.${today}`)
    if (cleanSearch(term)) q = q.or(ilikeOr(['title', 'company', 'description'], term))
    if (cleanSearch(loc)) q = q.ilike('location', `%${cleanSearch(loc)}%`)
    if (minSalary !== 'any') q = q.or(`salary_max.gte.${Number(minSalary)},salary_min.gte.${Number(minSalary)}`)
    if (posted !== 'any') q = q.gte('created_at', startOfDayIso(daysAgo(Number(posted))))
    const appliedIds = [...a.applied.keys()]
    if (hideApplied && appliedIds.length) q = q.not('id', 'in', `(${appliedIds.join(',')})`)
    const { data: rows, count, error: e } = await q.order(s.column, { ascending: s.ascending, nullsFirst: false }).order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    const jobs = (rows ?? []) as PublicJob[]
    const companies = await fetchCompanies(jobs.map((j) => j.recruiter_id))
    return { jobs, total: count ?? 0, companies }
  }, [term, loc, minSalary, posted, hideApplied, sort, page, pageSize, hideApplied ? a.applied.size : 0])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }
  const filtered = !!(cleanSearch(term) || cleanSearch(loc) || minSalary !== 'any' || posted !== 'any' || hideApplied)

  return (
    <>
      <PageHeader title="Browse jobs" description="Live vacancies that are open for applications. Closed jobs and jobs past their deadline are hidden." />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search jobs" value={search} onChange={reset(setSearch)} placeholder="Job title, company or keyword…" />
          <SearchBox label="Location" value={location} onChange={reset(setLocation)} placeholder="Location (e.g. Dhaka, Remote)" />
          <FilterSelect label="Salary at least" value={minSalary} onChange={reset(setMinSalary)} options={[{ value: 'any', label: 'Any salary' }, { value: '20000', label: '20,000+' }, { value: '40000', label: '40,000+' }, { value: '60000', label: '60,000+' }, { value: '100000', label: '100,000+' }]} />
          <FilterSelect label="Posted" value={posted} onChange={reset(setPosted)} options={[{ value: 'any', label: 'Any time' }, { value: '1', label: 'Last 24 hours' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }]} />
          <FilterSelect label="Sort" value={sort} onChange={reset(setSort)} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} />
          <label className="adm-check adm-check-inline"><input type="checkbox" checked={hideApplied} onChange={(e) => reset(setHideApplied)(e.target.checked)} /> Hide jobs I applied to</label>
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className={`adm-job-list ${loading ? 'is-loading' : ''}`}>
            {loading && !data && Array.from({ length: 4 }).map((_, i) => <div key={i} className="adm-job-card adm-job-skel"><span className="adm-skel" /><span className="adm-skel" /></div>)}
            {(data?.jobs ?? []).map((j) => <JobCard key={j.id} job={j} company={data?.companies.get(j.recruiter_id)} />)}
            {data && data.jobs.length === 0 && <EmptyState icon={<Briefcase size={20} />} title={filtered ? 'No jobs match your search' : 'No open jobs right now'} message={filtered ? 'Try fewer filters or a different keyword.' : 'New vacancies appear here as soon as recruiters publish them.'} />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
      <p className="adm-muted adm-small adm-footnote">Job category and remote/on-site filters aren't available because job posts don't record those details yet.</p>
    </>
  )
}
