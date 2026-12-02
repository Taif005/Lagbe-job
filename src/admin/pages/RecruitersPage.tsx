import { useState } from 'react'
import { Building2, ExternalLink } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, embedCount, formatDate, ilikeOr, safeUrl } from '../lib'
import type { CountEmbed, Profile } from '../types'
import { Avatar, Badge, EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'

type Row = Pick<Profile, 'id' | 'full_name' | 'company_name' | 'company_location' | 'company_website' | 'company_logo_url' | 'designation' | 'created_at' | 'is_suspended'> & {
  jobs: { id: string; status: string; applications: CountEmbed }[] | null
}

const SORTS: Record<string, { column: string; ascending: boolean; label: string }> = {
  newest: { column: 'created_at', ascending: false, label: 'Newest first' },
  name: { column: 'full_name', ascending: true, label: 'Name A–Z' },
  company: { column: 'company_name', ascending: true, label: 'Company A–Z' },
}

export function RecruitersPage() {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const term = useDebounced(search)

  const { data, loading, error, reload } = useAsync(async () => {
    const s = SORTS[sort]
    let q = db().from('profiles')
      .select('id, full_name, company_name, company_location, company_website, company_logo_url, designation, company_description, created_at, is_suspended, jobs!jobs_recruiter_id_fkey(id, status, applications(count))', { count: 'exact' })
      .eq('role', 'recruiter')
    if (cleanSearch(term)) q = q.or(ilikeOr(['full_name', 'company_name', 'company_location', 'designation'], term))
    if (status === 'suspended') q = q.eq('is_suspended', true)
    if (status === 'active') q = q.eq('is_suspended', false)
    const { data: rows, count, error: e } = await q.order(s.column, { ascending: s.ascending, nullsFirst: false }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return { rows: (rows ?? []) as Row[], total: count ?? 0 }
  }, [term, status, sort, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  return (
    <>
      <PageHeader title="Recruiter management" description="Recruiters, their companies and posting activity. Counts are exact for each recruiter shown." />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search recruiters" value={search} onChange={reset(setSearch)} placeholder="Name, company, location…" />
          <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'all', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }]} />
          <FilterSelect label="Sort" value={sort} onChange={reset(setSort)} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} />
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>Recruiter</th><th className="adm-hide-md">Company location</th><th className="adm-hide-lg">Website</th><th className="adm-num">Jobs</th><th className="adm-num adm-hide-sm">Active</th><th className="adm-num adm-hide-sm">Applications</th><th className="adm-hide-sm">Joined</th><th><span className="adm-sr-only">Actions</span></th></tr>
              </thead>
              {loading && !data ? <SkeletonRows cols={8} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((r) => {
                    const jobs = r.jobs ?? []
                    const active = jobs.filter((j) => j.status === 'active').length
                    const apps = jobs.reduce((sum, j) => sum + embedCount(j.applications), 0)
                    const site = safeUrl(r.company_website)
                    return (
                      <tr key={r.id} className="adm-row-link" tabIndex={0} onClick={() => admin.openUser(r.id)} onKeyDown={(e) => { if (e.key === 'Enter') admin.openUser(r.id) }}>
                        <td>
                          <div className="adm-cell-user">
                            <Avatar name={r.company_name || r.full_name} url={r.company_logo_url} size={28} />
                            <div><strong>{r.full_name || 'Unnamed recruiter'}</strong>{r.is_suspended && <Badge tone="red">Suspended</Badge>}<span className="adm-cell-sub">{r.company_name || 'No company set'}{r.designation ? ` · ${r.designation}` : ''}</span></div>
                          </div>
                        </td>
                        <td className="adm-hide-md">{r.company_location || <span className="adm-muted">—</span>}</td>
                        <td className="adm-hide-lg">{site ? <a href={site} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className="adm-link adm-ellipsis">{new URL(site).hostname} <ExternalLink size={11} /></a> : <span className="adm-muted">—</span>}</td>
                        <td className="adm-num">{jobs.length}</td>
                        <td className="adm-num adm-hide-sm">{active}</td>
                        <td className="adm-num adm-hide-sm">{apps}</td>
                        <td className="adm-hide-sm adm-nowrap">{formatDate(r.created_at)}</td>
                        <td>
                          {jobs.length > 0 && <div className="adm-row-actions"><button type="button" className="adm-link adm-nowrap" onClick={(e) => { e.stopPropagation(); admin.navigate('jobs', { recruiterId: r.id, recruiterLabel: r.full_name || r.company_name || 'Recruiter' }) }}>Jobs</button>{apps > 0 && <button type="button" className="adm-link adm-nowrap" onClick={(e) => { e.stopPropagation(); admin.navigate('applications', { recruiterId: r.id, recruiterLabel: r.full_name || r.company_name || 'Recruiter' }) }}>Applications</button>}</div>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && <EmptyState icon={<Building2 size={20} />} title="No recruiters found" />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
