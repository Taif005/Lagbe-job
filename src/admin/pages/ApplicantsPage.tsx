import { useState } from 'react'
import { UserSearch } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, embedCount, formatDate, ilikeOr } from '../lib'
import type { CountEmbed, Profile } from '../types'
import { Avatar, Badge, EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'

type Row = Pick<Profile, 'id' | 'full_name' | 'location' | 'headline' | 'skills' | 'education' | 'experience' | 'created_at' | 'profile_photo_url' | 'is_suspended'> & {
  applications: CountEmbed
  resumes: CountEmbed
}

const SORTS: Record<string, { column: string; ascending: boolean; label: string }> = {
  newest: { column: 'created_at', ascending: false, label: 'Newest first' },
  oldest: { column: 'created_at', ascending: true, label: 'Oldest first' },
  name: { column: 'full_name', ascending: true, label: 'Name A–Z' },
}

const clip = (v: string | null, n = 70) => (v && v.length > n ? `${v.slice(0, n)}…` : v)

export function ApplicantsPage() {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const term = useDebounced(search)
  const loc = useDebounced(location)

  const { data, loading, error, reload } = useAsync(async () => {
    const s = SORTS[sort]
    let q = db().from('profiles')
      .select('id, full_name, location, headline, skills, education, experience, created_at, profile_photo_url, is_suspended, applications(count), resumes(count)', { count: 'exact' })
      .eq('role', 'employee')
    if (cleanSearch(term)) q = q.or(ilikeOr(['full_name', 'headline', 'skills', 'education', 'experience'], term))
    if (cleanSearch(loc)) q = q.ilike('location', `%${cleanSearch(loc)}%`)
    const { data: rows, count, error: e } = await q.order(s.column, { ascending: s.ascending, nullsFirst: false }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return { rows: (rows ?? []) as Row[], total: count ?? 0 }
  }, [term, loc, sort, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  return (
    <>
      <PageHeader title="Applicant management" description="Job seekers, their career profile and activity. Open a row for full history, saved jobs and resumes." />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search applicants" value={search} onChange={reset(setSearch)} placeholder="Name, headline, skills, education…" />
          <SearchBox label="Filter by location" value={location} onChange={reset(setLocation)} placeholder="Location" />
          <FilterSelect label="Sort" value={sort} onChange={reset(setSort)} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} />
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>Applicant</th><th className="adm-hide-md">Location</th><th className="adm-hide-lg">Skills</th><th className="adm-hide-lg">Education</th><th className="adm-num">Apps</th><th className="adm-num adm-hide-sm">Resumes</th><th className="adm-hide-sm">Joined</th></tr>
              </thead>
              {loading && !data ? <SkeletonRows cols={7} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((a) => (
                    <tr key={a.id} className="adm-row-link" tabIndex={0} onClick={() => admin.openUser(a.id)} onKeyDown={(e) => { if (e.key === 'Enter') admin.openUser(a.id) }}>
                      <td>
                        <div className="adm-cell-user">
                          <Avatar name={a.full_name} url={a.profile_photo_url} size={28} />
                          <div><strong>{a.full_name || 'Unnamed applicant'}</strong>{a.is_suspended && <Badge tone="red">Suspended</Badge>}<span className="adm-cell-sub">{a.headline || (a.experience ? clip(a.experience, 50) : 'No headline')}</span></div>
                        </div>
                      </td>
                      <td className="adm-hide-md">{a.location || <span className="adm-muted">—</span>}</td>
                      <td className="adm-hide-lg adm-clip">{clip(a.skills) || <span className="adm-muted">—</span>}</td>
                      <td className="adm-hide-lg adm-clip">{clip(a.education, 50) || <span className="adm-muted">—</span>}</td>
                      <td className="adm-num">
                        {embedCount(a.applications) > 0
                          ? <button type="button" className="adm-link" onClick={(e) => { e.stopPropagation(); admin.navigate('applications', { employeeId: a.id, employeeLabel: a.full_name || 'Applicant' }) }}>{embedCount(a.applications)}</button>
                          : 0}
                      </td>
                      <td className="adm-num adm-hide-sm">{embedCount(a.resumes)}</td>
                      <td className="adm-hide-sm adm-nowrap">{formatDate(a.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && <EmptyState icon={<UserSearch size={20} />} title="No applicants found" />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
