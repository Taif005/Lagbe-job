import { useState } from 'react'
import { History } from 'lucide-react'
import { useAdmin, useAsync } from '../hooks'
import { db, endOfDayIso, formatDateTime, startOfDayIso } from '../lib'
import type { AuditEntry, SectionParams } from '../types'
import { Badge, DateInput, EmptyState, ErrorBox, FilterChip, FilterSelect, PageHeader, Pagination, Panel, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { appStatusLabel } from '../../dashboard/status'

const ACTION_LABEL: Record<string, string> = {
  update: 'Edited',
  delete: 'Deleted',
  auth_suspend: 'Suspended (Auth)',
  auth_restore: 'Restored (Auth)',
  auth_delete: 'Deleted account',
  application_status: 'Application status',
  interview_reschedule: 'Interview rescheduled',
  interview_cancelled: 'Interview cancelled',
  interview_completed: 'Interview completed',
  interview_no_show: 'Interview no-show',
}

const AREAS = [
  { value: 'all', label: 'All areas' },
  { value: 'profiles', label: 'Users / roles' },
  { value: 'auth.users', label: 'Accounts (Auth)' },
  { value: 'jobs', label: 'Jobs' },
  { value: 'applications', label: 'Applications' },
  { value: 'interviews', label: 'Interviews' },
  { value: 'contact_messages', label: 'Messages' },
  { value: 'platform_settings', label: 'Platform settings' },
  { value: 'interview_questions', label: 'Question bank' },
]

type Details = { changed?: string[]; before?: Record<string, unknown>; after?: Record<string, unknown>; snapshot?: Record<string, unknown>; reason?: string | null; note?: string | null; name?: string | null; job?: string | null }

function fmt(key: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (key === 'status' && typeof v === 'string') return appStatusLabel(v)
  if (key === 'scheduled_at' && typeof v === 'string') return formatDateTime(v)
  return String(v)
}

function describe(e: AuditEntry): string {
  const d = e.details as Details
  const parts: string[] = []
  if (d.job) parts.push(`job: ${d.job}`)
  if (d.before || d.after) {
    for (const k of Object.keys(d.after ?? {})) parts.push(`${k}: ${fmt(k, d.before?.[k])} → ${fmt(k, d.after?.[k])}`)
  }
  if (d.changed) {
    const shown = Object.keys(d.after ?? {})
    const rest = d.changed.filter((k) => !shown.includes(k) && k !== 'updated_by')
    if (rest.length) parts.push(`fields: ${rest.join(', ')}`)
  }
  if (d.snapshot) parts.push(String(d.snapshot.title ?? d.snapshot.subject ?? d.snapshot.full_name ?? ''))
  if (d.name) parts.push(d.name)
  if (d.reason) parts.push(`reason: ${d.reason}`)
  if (d.note) parts.push(`note: ${d.note}`)
  return parts.filter(Boolean).join(' · ')
}

export function AuditPage({ params }: { params: SectionParams }) {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [area, setArea] = useState(params.auditTable ?? 'all')
  const [targetId, setTargetId] = useState(params.auditTargetId ?? '')
  const [actor, setActor] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(0)

  const admins = useAsync(async () => {
    const { data, error } = await db().from('profiles').select('id, full_name').eq('role', 'admin').order('full_name')
    if (error) throw error
    return data ?? []
  }, [])

  const { data, loading, error, reload } = useAsync(async () => {
    let q = db().from('admin_audit_log').select('*', { count: 'exact' })
    if (area !== 'all') q = q.eq('target_table', area)
    if (targetId) q = q.eq('target_id', targetId)
    if (actor !== 'all') q = q.eq('admin_id', actor)
    if (from) q = q.gte('created_at', startOfDayIso(from))
    if (to) q = q.lte('created_at', endOfDayIso(to))
    const { data: rows, count, error: e } = await q.order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    const list = (rows ?? []) as AuditEntry[]
    const ids = [...new Set(list.map((r) => r.admin_id).filter(Boolean))] as string[]
    const names = new Map<string, string>()
    if (ids.length) {
      const { data: people } = await db().from('profiles').select('id, full_name').in('id', ids)
      for (const p of people ?? []) names.set(p.id as string, (p.full_name as string) || 'Admin')
    }
    return { rows: list, total: count ?? 0, names }
  }, [area, targetId, actor, from, to, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  const target = (e: AuditEntry) => {
    if (!e.target_id) return <span className="adm-muted">{e.target_table}</span>
    if (e.target_table === 'jobs' && e.action !== 'delete') return <button type="button" className="adm-link" onClick={() => admin.openJob(e.target_id!)}>Job</button>
    if ((e.target_table === 'profiles' || e.target_table === 'auth.users') && e.action !== 'auth_delete') return <button type="button" className="adm-link" onClick={() => admin.openUser(e.target_id!)}>User</button>
    if (e.target_table === 'applications') return <button type="button" className="adm-link" onClick={() => admin.openApplication(e.target_id!)}>Application</button>
    return <span>{AREAS.find((a) => a.value === e.target_table)?.label ?? e.target_table}</span>
  }

  return (
    <>
      <PageHeader title="Audit logs" description="A tamper-resistant record of administrative actions. Rows are written by the database itself; nobody can edit or delete them from the app." />
      <Panel flush>
        <Toolbar>
          <FilterSelect label="Area" value={area} onChange={reset(setArea)} options={AREAS} />
          <FilterSelect label="Admin" value={actor} onChange={reset(setActor)} options={[{ value: 'all', label: 'All admins' }, ...(admins.data ?? []).map((a) => ({ value: a.id as string, label: (a.full_name as string) || 'Admin' }))]} />
          <DateInput label="From" value={from} onChange={reset(setFrom)} max={to || undefined} />
          <DateInput label="To" value={to} onChange={reset(setTo)} min={from || undefined} />
        </Toolbar>
        {targetId && <div className="adm-chips"><FilterChip label={`Record ${targetId.slice(0, 8)}…`} onClear={() => reset(setTargetId)('')} /></div>}
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>When</th><th>Admin</th><th>Action</th><th className="adm-hide-sm">Target</th><th className="adm-hide-md">Details</th></tr></thead>
              {loading && !data ? <SkeletonRows cols={5} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((e) => (
                    <tr key={e.id}>
                      <td className="adm-nowrap">{formatDateTime(e.created_at)}</td>
                      <td>{e.admin_id ? data?.names.get(e.admin_id) ?? 'Admin' : <span className="adm-muted">Deleted admin</span>}</td>
                      <td><Badge tone={e.action.includes('delete') || e.action.includes('cancel') ? 'red' : e.action.includes('suspend') ? 'amber' : 'neutral'}>{ACTION_LABEL[e.action] ?? e.action}</Badge><span className="adm-cell-sub adm-only-sm">{describe(e)}</span></td>
                      <td className="adm-hide-sm">{target(e)}</td>
                      <td className="adm-hide-md adm-audit-detail">{describe(e) || <span className="adm-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && <EmptyState icon={<History size={20} />} title="No audit entries" message="Role changes, suspensions, job edits, application overrides, interview changes and settings changes appear here." />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
      <p className="adm-muted adm-small adm-footnote">Recruiters' own day-to-day changes (shortlisting, scheduling) are recorded in each application's history rather than here.</p>
    </>
  )
}
