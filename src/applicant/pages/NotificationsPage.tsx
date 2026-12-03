import { useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, errorMessage, formatDateTime, relativeTime } from '../../dashboard/lib'
import { EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, Toolbar } from '../../dashboard/ui'
import { useApplicant } from '../context'
import type { ApplicantSection } from '../types'

type Row = { id: string; type: string | null; message: string | null; created_at: string; read_at: string | null }

/** Where a notification leads (the table stores a type, not a link). */
const TARGET: Record<string, { section: ApplicantSection; label: string }> = {
  application_submitted: { section: 'applications', label: 'View applications' },
  application_status: { section: 'applications', label: 'View applications' },
  interview_scheduled: { section: 'interviews', label: 'View interviews' },
  interview_rescheduled: { section: 'interviews', label: 'View interviews' },
  interview_cancelled: { section: 'interviews', label: 'View interviews' },
  support_reply: { section: 'messages', label: 'View conversation' },
}

export function NotificationsPage() {
  const a = useApplicant()
  const pageSize = a.prefs.pageSize
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)

  const { data, loading, error, reload } = useAsync(async () => {
    let q = db().from('notifications').select('id, type, message, created_at, read_at', { count: 'exact' }).eq('user_id', a.me.id)
    if (filter === 'unread') q = q.is('read_at', null)
    const { data: rows, count, error: e } = await q.order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return { rows: (rows ?? []) as Row[], total: count ?? 0 }
  }, [filter, page, pageSize, a.refreshKey])

  const markRead = async (ids: string[] | 'all') => {
    setBusy(true)
    try {
      let q = db().from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', a.me.id).is('read_at', null)
      if (ids !== 'all') q = q.in('id', ids)
      const { error: e } = await q
      if (e) throw e
      a.notifyChanged()
    } catch (e) {
      a.toast(`Could not update notifications: ${errorMessage(e)}`, 'error')
    } finally { setBusy(false) }
  }

  const go = (n: Row) => {
    const t = TARGET[n.type ?? '']
    if (!n.read_at) void markRead([n.id])
    if (t) a.navigate(t.section)
  }

  return (
    <>
      <PageHeader title="Notifications" description="Updates about your applications and interviews. Shown only to you." actions={<button type="button" className="adm-btn" disabled={busy} onClick={() => void markRead('all')}><CheckCheck size={14} /> Mark all as read</button>} />
      <Panel flush>
        <Toolbar><FilterSelect label="Show" value={filter} onChange={(v) => { setFilter(v); setPage(0) }} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread only' }]} /></Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <>
            <ul className={`adm-notif-list ${loading ? 'is-loading' : ''}`}>
              {loading && !data && Array.from({ length: 4 }).map((_, i) => <li key={i} className="adm-msg-skel"><span className="adm-skel" /><span className="adm-skel" /></li>)}
              {(data?.rows ?? []).map((n) => {
                const t = TARGET[n.type ?? '']
                return (
                  <li key={n.id} className={n.read_at ? '' : 'is-unread'}>
                    <span className="adm-notif-dot" aria-hidden="true" />
                    <div>
                      <p>{n.message || '(no message)'}</p>
                      <span className="adm-muted adm-small" title={formatDateTime(n.created_at)}>{relativeTime(n.created_at)}{n.read_at ? '' : ' · unread'}</span>
                    </div>
                    <div className="adm-row-actions">
                      {t && <button type="button" className="adm-btn adm-btn-sm" onClick={() => go(n)}>{t.label}</button>}
                      {!n.read_at && <button type="button" className="adm-btn adm-btn-sm adm-btn-ghost" disabled={busy} onClick={() => void markRead([n.id])}>Mark read</button>}
                    </div>
                  </li>
                )
              })}
            </ul>
            {data && data.rows.length === 0 && <EmptyState icon={<Bell size={20} />} title={filter === 'unread' ? "You're all caught up" : 'No notifications yet'} message="You'll be notified here when you apply, when a recruiter updates your application, and about interviews." />}
          </>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
