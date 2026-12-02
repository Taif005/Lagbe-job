import { useState } from 'react'
import { FileText, ShieldCheck } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, embedCount, endOfDayIso, errorMessage, formatDate, one, openResumeFile, startOfDayIso } from '../lib'
import type { CountEmbed, Resume, SectionParams } from '../types'
import { DateInput, EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'

type Row = Resume & { owner: { id: string; full_name: string | null } | null; applications: CountEmbed }

export function ResumesPage(_props: { params: SectionParams }) {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [asc, setAsc] = useState(false)
  const [page, setPage] = useState(0)
  const [opening, setOpening] = useState<string | null>(null)
  const term = useDebounced(search)

  const { data, loading, error, reload } = useAsync(async () => {
    let q = db().from('resumes').select('id, employee_id, file_name, storage_path, created_at, owner:profiles(id, full_name), applications(count)', { count: 'exact' })
    if (cleanSearch(term)) q = q.ilike('file_name', `%${cleanSearch(term)}%`)
    if (from) q = q.gte('created_at', startOfDayIso(from))
    if (to) q = q.lte('created_at', endOfDayIso(to))
    const { data: rows, count, error: e } = await q.order('created_at', { ascending: asc }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return { rows: (rows ?? []).map((r) => ({ ...r, owner: one(r.owner) })) as Row[], total: count ?? 0 }
  }, [term, from, to, asc, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  const view = async (r: Row) => {
    setOpening(r.id)
    try { await openResumeFile(r) } catch (e) { admin.toast(errorMessage(e), 'error') } finally { setOpening(null) }
  }

  return (
    <>
      <PageHeader title="Resume management" description="Resume metadata from the private 'resumes' bucket. Files open through a signed link that expires after 60 seconds." />
      <div className="adm-callout"><ShieldCheck size={16} /><span>The bucket stays private. Admin access to files is granted only by the <code>admin_read_resume_files</code> storage policy, which checks <code>is_admin()</code> on every request.</span></div>
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search file name" value={search} onChange={reset(setSearch)} placeholder="File name…" />
          <DateInput label="Uploaded from" value={from} onChange={reset(setFrom)} max={to || undefined} />
          <DateInput label="to" value={to} onChange={reset(setTo)} min={from || undefined} />
          <FilterSelect label="Sort" value={asc ? 'oldest' : 'newest'} onChange={(v) => reset(setAsc)(v === 'oldest')} options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>File</th><th>Applicant</th><th className="adm-hide-sm">Uploaded</th><th className="adm-num">Used in</th><th><span className="adm-sr-only">Actions</span></th></tr></thead>
              {loading && !data ? <SkeletonRows cols={5} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((r) => {
                    const used = embedCount(r.applications)
                    return (
                      <tr key={r.id}>
                        <td><span className="adm-cell-file"><FileText size={15} /> <span className="adm-ellipsis">{r.file_name}</span></span></td>
                        <td>{r.owner ? <button type="button" className="adm-link" onClick={() => admin.openUser(r.owner!.id)}>{r.owner.full_name || 'Applicant'}</button> : <span className="adm-muted">Unknown</span>}</td>
                        <td className="adm-hide-sm adm-nowrap">{formatDate(r.created_at)}</td>
                        <td className="adm-num">
                          {used > 0
                            ? <button type="button" className="adm-link" onClick={() => admin.navigate('applications', { resumeId: r.id, resumeLabel: r.file_name })}>{used} app{used === 1 ? '' : 's'}</button>
                            : <span className="adm-muted">0</span>}
                        </td>
                        <td className="adm-right"><button type="button" className="adm-btn adm-btn-sm" disabled={opening === r.id} onClick={() => void view(r)}>{opening === r.id ? 'Opening…' : 'View'}</button></td>
                      </tr>
                    )
                  })}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && <EmptyState icon={<FileText size={20} />} title="No resumes found" />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
