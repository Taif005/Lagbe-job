import { useState } from 'react'
import { Users } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { db, endOfDayIso, fetchAuthInfo, formatDate, ilikeOr, cleanSearch, startOfDayIso } from '../lib'
import type { AuthInfo, Profile, SectionParams } from '../types'
import { Avatar, Badge, DateInput, EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, RoleBadge, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'

type Row = Pick<Profile, 'id' | 'full_name' | 'role' | 'phone' | 'location' | 'created_at' | 'profile_photo_url' | 'company_name' | 'headline' | 'is_suspended'>

const SORTS: Record<string, { column: string; ascending: boolean; label: string }> = {
  newest: { column: 'created_at', ascending: false, label: 'Newest first' },
  oldest: { column: 'created_at', ascending: true, label: 'Oldest first' },
  name_az: { column: 'full_name', ascending: true, label: 'Name A–Z' },
  name_za: { column: 'full_name', ascending: false, label: 'Name Z–A' },
}

export function UsersPage(_props: { params: SectionParams }) {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('all')
  const [status, setStatus] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const term = useDebounced(search)

  const { data, loading, error, reload } = useAsync(async () => {
    const s = SORTS[sort]
    let q = db().from('profiles')
      .select('id, full_name, role, phone, location, created_at, profile_photo_url, company_name, headline, is_suspended', { count: 'exact' })
    if (cleanSearch(term)) q = q.or(ilikeOr(['full_name', 'phone', 'location', 'company_name', 'headline'], term))
    if (role !== 'all') q = q.eq('role', role)
    if (status === 'suspended') q = q.eq('is_suspended', true)
    if (status === 'active') q = q.eq('is_suspended', false)
    if (from) q = q.gte('created_at', startOfDayIso(from))
    if (to) q = q.lte('created_at', endOfDayIso(to))
    const { data: rows, count, error: e } = await q.order(s.column, { ascending: s.ascending, nullsFirst: false }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    const list = (rows ?? []) as Row[]
    const auth = await fetchAuthInfo(list.map((r) => r.id))
    return { rows: list, total: count ?? 0, auth }
  }, [term, role, status, from, to, sort, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  return (
    <>
      <PageHeader title="User management" description="Every registered profile. Click a row to view details, edit, change role or suspend." />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search users" value={search} onChange={reset(setSearch)} placeholder="Name, phone, location, company…" />
          <FilterSelect label="Role" value={role} onChange={reset(setRole)} options={[{ value: 'all', label: 'All roles' }, { value: 'employee', label: 'Applicants' }, { value: 'recruiter', label: 'Recruiters' }, { value: 'admin', label: 'Admins' }]} />
          <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'all', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }]} />
          <DateInput label="Joined from" value={from} onChange={reset(setFrom)} max={to || undefined} />
          <DateInput label="to" value={to} onChange={reset(setTo)} min={from || undefined} />
          <FilterSelect label="Sort" value={sort} onChange={reset(setSort)} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} />
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>User</th><th className="adm-hide-sm">Email</th><th>Role</th><th className="adm-hide-md">Phone</th><th className="adm-hide-md">Location</th><th className="adm-hide-sm">Joined</th></tr>
              </thead>
              {loading && !data ? <SkeletonRows cols={6} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((u) => (
                    <tr key={u.id} className="adm-row-link" tabIndex={0} onClick={() => admin.openUser(u.id)} onKeyDown={(e) => { if (e.key === 'Enter') admin.openUser(u.id) }}>
                      <td>
                        <div className="adm-cell-user">
                          <Avatar name={u.full_name} url={u.profile_photo_url} size={28} />
                          <div><strong>{u.full_name || 'Unnamed user'}</strong>{u.is_suspended && <Badge tone="red">Suspended</Badge>}<span className="adm-cell-sub">{u.role === 'recruiter' ? u.company_name : u.headline}</span></div>
                        </div>
                      </td>
                      <td className="adm-hide-sm">{emailOf(data?.auth, u.id)}</td>
                      <td><RoleBadge role={u.role} /></td>
                      <td className="adm-hide-md">{u.phone || <span className="adm-muted">—</span>}</td>
                      <td className="adm-hide-md">{u.location || <span className="adm-muted">—</span>}</td>
                      <td className="adm-hide-sm adm-nowrap">{formatDate(u.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && <EmptyState icon={<Users size={20} />} title="No users match these filters" message="Try clearing the search or filters." />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}

function emailOf(map: Map<string, AuthInfo> | undefined, id: string) {
  const email = map?.get(id)?.email
  return email ? <span className="adm-ellipsis">{email}</span> : <span className="adm-muted">—</span>
}
