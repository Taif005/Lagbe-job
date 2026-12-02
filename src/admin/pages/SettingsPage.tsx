import { useState } from 'react'
import { CheckCircle2, CircleAlert, CircleHelp, History, Loader2, SlidersHorizontal, Stethoscope } from 'lucide-react'
import { useAdmin, useAsync } from '../hooks'
import { db, errorMessage, formatDateTime, invokeAdminUsers } from '../lib'
import type { AuditEntry } from '../types'
import { Badge, EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SkeletonRows, Toolbar } from '../../dashboard/ui'

type Check = { label: string; state: 'ok' | 'fail' | 'warn'; detail: string }

async function runChecks(): Promise<Check[]> {
  const client = db()
  const [stats, msgCols, profileCols, audit, edge] = await Promise.all([
    client.rpc('admin_dashboard_stats'),
    client.from('contact_messages').select('status').limit(1),
    client.from('profiles').select('is_suspended').limit(1),
    client.from('admin_audit_log').select('id').limit(1),
    invokeAdminUsers({ action: 'ping' }),
  ])
  return [
    { label: 'Admin SQL migration (functions & policies)', state: stats.error ? 'fail' : 'ok', detail: stats.error ? errorMessage(stats.error) : 'is_admin(), admin RPCs and admin RLS policies respond.' },
    { label: 'Profile suspension columns', state: profileCols.error ? 'fail' : 'ok', detail: profileCols.error ? errorMessage(profileCols.error) : 'profiles.is_suspended is available.' },
    { label: 'Contact message status', state: msgCols.error ? 'fail' : 'ok', detail: msgCols.error ? errorMessage(msgCols.error) : 'contact_messages.status is available.' },
    { label: 'Audit log', state: audit.error ? 'fail' : 'ok', detail: audit.error ? errorMessage(audit.error) : 'admin_audit_log is readable by admins.' },
    {
      label: 'admin-users Edge Function',
      state: edge.ok ? 'ok' : 'warn',
      detail: edge.ok ? 'Deployed and verified your admin role server-side. Suspension blocks Auth sign-in; account deletion is available.' : `Not available (${edge.message}). Suspension will only set the profile flag, and account deletion is disabled until it is deployed.`,
    },
  ]
}

const ACTION_LABEL: Record<string, string> = {
  update: 'Updated', delete: 'Deleted', auth_suspend: 'Suspended (Auth)', auth_restore: 'Restored (Auth)', auth_delete: 'Deleted account',
}

function describe(entry: AuditEntry): string {
  const d = entry.details as { changed?: string[]; before?: Record<string, unknown>; after?: Record<string, unknown>; snapshot?: Record<string, unknown>; reason?: string; name?: string }
  if (d.changed) {
    const tracked = Object.keys(d.after ?? {})
    const parts = tracked.map((k) => `${k}: ${String(d.before?.[k] ?? '—')} → ${String(d.after?.[k] ?? '—')}`)
    const others = d.changed.filter((k) => !tracked.includes(k))
    if (others.length) parts.push(`fields: ${others.join(', ')}`)
    return parts.join('; ')
  }
  if (d.snapshot) return String(d.snapshot.title ?? d.snapshot.subject ?? d.snapshot.full_name ?? '')
  return [d.name, d.reason ? `reason: ${d.reason}` : ''].filter(Boolean).join(' · ')
}

export function SettingsPage() {
  const admin = useAdmin()
  const [table, setTable] = useState('all')
  const [page, setPage] = useState(0)
  const pageSize = admin.prefs.pageSize
  const checks = useAsync(runChecks, [])

  const audit = useAsync(async () => {
    let q = db().from('admin_audit_log').select('*', { count: 'exact' })
    if (table !== 'all') q = q.eq('target_table', table)
    const { data, count, error } = await q.order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
    if (error) throw error
    const rows = (data ?? []) as AuditEntry[]
    const ids = [...new Set(rows.map((r) => r.admin_id).filter(Boolean))] as string[]
    const names = new Map<string, string>()
    if (ids.length) {
      const { data: admins } = await db().from('profiles').select('id, full_name').in('id', ids)
      for (const a of admins ?? []) names.set(a.id as string, (a.full_name as string) || 'Admin')
    }
    return { rows, total: count ?? 0, names }
  }, [table, page, pageSize, admin.refreshKey])

  return (
    <>
      <PageHeader title="Platform settings" description="Only settings that have a real effect are shown here. Supabase secrets and project configuration are managed in the Supabase dashboard, never from this page." />

      <div className="adm-grid-2">
        <Panel title={<><SlidersHorizontal size={15} /> Dashboard preferences</>}>
          <p className="adm-muted adm-small">Saved in this browser only.</p>
          <div className="adm-pref-row">
            <FilterSelect label="Rows per page" value={String(admin.prefs.pageSize)} onChange={(v) => admin.setPrefs({ ...admin.prefs, pageSize: Number(v) })} options={[{ value: '10', label: '10' }, { value: '20', label: '20' }, { value: '50', label: '50' }]} />
          </div>
          <label className="adm-check">
            <input type="checkbox" checked={admin.prefs.sidebarCollapsed} onChange={(e) => admin.setPrefs({ ...admin.prefs, sidebarCollapsed: e.target.checked })} />
            Collapse the sidebar on desktop
          </label>
        </Panel>

        <Panel title={<><Stethoscope size={15} /> System checks</>} actions={<button type="button" className="adm-btn adm-btn-sm" onClick={checks.reload} disabled={checks.loading}>Re-run</button>}>
          {checks.loading ? <p className="adm-muted"><Loader2 size={14} className="adm-spin adm-inline-icon" /> Running checks…</p>
            : checks.error ? <ErrorBox error={checks.error} />
            : (
              <ul className="adm-checks">
                {(checks.data ?? []).map((c) => (
                  <li key={c.label}>
                    {c.state === 'ok' ? <CheckCircle2 size={16} className="adm-ok" /> : c.state === 'warn' ? <CircleHelp size={16} className="adm-warn" /> : <CircleAlert size={16} className="adm-fail" />}
                    <div><strong>{c.label}</strong><span>{c.detail}</span></div>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>

      <Panel title={<><History size={15} /> Administrative audit log</>} flush>
        <Toolbar>
          <FilterSelect label="Area" value={table} onChange={(v) => { setTable(v); setPage(0) }} options={[{ value: 'all', label: 'All' }, { value: 'profiles', label: 'Profiles / roles' }, { value: 'jobs', label: 'Jobs' }, { value: 'contact_messages', label: 'Messages' }, { value: 'auth.users', label: 'Accounts (Auth)' }]} />
        </Toolbar>
        {audit.error ? <div className="adm-pad"><ErrorBox error={audit.error} onRetry={audit.reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>When</th><th>Admin</th><th>Action</th><th className="adm-hide-sm">Target</th><th className="adm-hide-md">Details</th></tr></thead>
              {audit.loading && !audit.data ? <SkeletonRows cols={5} /> : (
                <tbody>
                  {(audit.data?.rows ?? []).map((e) => (
                    <tr key={e.id}>
                      <td className="adm-nowrap">{formatDateTime(e.created_at)}</td>
                      <td>{e.admin_id ? audit.data?.names.get(e.admin_id) ?? 'Admin' : <span className="adm-muted">Deleted admin</span>}</td>
                      <td><Badge tone={e.action.includes('delete') ? 'red' : e.action.includes('suspend') ? 'amber' : 'neutral'}>{ACTION_LABEL[e.action] ?? e.action}</Badge></td>
                      <td className="adm-hide-sm">
                        {e.target_table === 'jobs' && e.action !== 'delete' && e.target_id ? <button type="button" className="adm-link" onClick={() => admin.openJob(e.target_id!)}>Job</button>
                          : (e.target_table === 'profiles' || (e.target_table === 'auth.users' && e.action !== 'auth_delete')) && e.target_id ? <button type="button" className="adm-link" onClick={() => admin.openUser(e.target_id!)}>User</button>
                          : <span>{e.target_table}</span>}
                      </td>
                      <td className="adm-hide-md adm-clip">{describe(e)}</td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {audit.data && audit.data.rows.length === 0 && <EmptyState icon={<History size={20} />} title="No admin actions recorded yet" message="Role changes, suspensions, job edits and deletions will appear here." />}
          </div>
        )}
        {audit.data && <Pagination page={page} pageSize={pageSize} total={audit.data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
