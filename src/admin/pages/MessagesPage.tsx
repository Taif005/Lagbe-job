import { useEffect, useState } from 'react'
import { CheckCheck, Mail, MailOpen, Reply, Trash2 } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, errorMessage, formatDateTime, ilikeOr, isMissingMigration, relativeTime } from '../lib'
import type { ContactMessage, MessageStatus } from '../types'
import { EmptyState, ErrorBox, FilterSelect, MessageStatusBadge, PageHeader, Pagination, Panel, SearchBox, Toolbar } from '../../dashboard/ui'

export function MessagesPage() {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [asc, setAsc] = useState(false)
  const [page, setPage] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const term = useDebounced(search)

  const { data, loading, error, reload } = useAsync(async () => {
    let q = db().from('contact_messages').select('id, name, email, subject, message, created_at, status, read_at, resolved_at', { count: 'exact' })
    if (cleanSearch(term)) q = q.or(ilikeOr(['name', 'email', 'subject', 'message'], term))
    if (status !== 'all') q = q.eq('status', status)
    const { data: rows, count, error: e } = await q.order('created_at', { ascending: asc }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return { rows: (rows ?? []) as ContactMessage[], total: count ?? 0 }
  }, [term, status, asc, page, pageSize, admin.refreshKey])

  const selected = data?.rows.find((m) => m.id === selectedId) ?? null
  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  const setMessageStatus = async (m: ContactMessage, next: MessageStatus, quiet = false) => {
    setBusy(true)
    try {
      const now = new Date().toISOString()
      const patch: Record<string, string | null> = { status: next }
      if (next === 'new') { patch.read_at = null; patch.resolved_at = null }
      if (next === 'read') { patch.read_at = m.read_at ?? now; patch.resolved_at = null }
      if (next === 'resolved') { patch.read_at = m.read_at ?? now; patch.resolved_at = now }
      const { data: saved, error: e } = await db().from('contact_messages').update(patch).eq('id', m.id).select('id').maybeSingle()
      if (e) throw e
      if (!saved) throw new Error('The update was not permitted.')
      if (!quiet) admin.toast(next === 'resolved' ? 'Marked as resolved.' : next === 'new' ? 'Marked as unread.' : 'Marked as read.', 'success')
      admin.notifyChanged()
    } catch (err) {
      admin.toast(`Could not update message: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  // Opening a new message marks it as read.
  useEffect(() => {
    if (selected && selected.status === 'new' && !busy) void setMessageStatus(selected, 'read', true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const remove = async (m: ContactMessage) => {
    const { confirmed } = await admin.confirm({ title: 'Delete message', message: `Permanently delete the message “${m.subject || '(no subject)'}” from ${m.name || 'unknown sender'}? This cannot be undone.`, confirmLabel: 'Delete', danger: true })
    if (!confirmed) return
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const { error: e, count } = await db().from('contact_messages').delete({ count: 'exact' }).eq('id', m.id)
      if (e) throw e
      if (!count) throw new Error('The delete was not permitted.')
      setSelectedId(null)
      admin.toast('Message deleted.', 'success')
      admin.notifyChanged()
    } catch (err) {
      admin.toast(`Could not delete message: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  return (
    <>
      <PageHeader title="Contact messages" description="Messages submitted through the public Contact Us form." />
      <div className="adm-inbox">
        <Panel flush className="adm-inbox-list">
          <Toolbar>
            <SearchBox label="Search messages" value={search} onChange={reset(setSearch)} placeholder="Sender, email, subject, text…" />
            <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'all', label: 'All' }, { value: 'new', label: 'New' }, { value: 'read', label: 'Read' }, { value: 'resolved', label: 'Resolved' }]} />
            <FilterSelect label="Sort" value={asc ? 'oldest' : 'newest'} onChange={(v) => reset(setAsc)(v === 'oldest')} options={[{ value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' }]} />
          </Toolbar>
          {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} />{isMissingMigration(error) && <p className="adm-muted adm-small">Message status requires the admin migration.</p>}</div> : (
            <>
              <ul className={`adm-msg-list ${loading ? 'is-loading' : ''}`}>
                {loading && !data && Array.from({ length: 5 }).map((_, i) => <li key={i} className="adm-msg-skel"><span className="adm-skel" /><span className="adm-skel" /></li>)}
                {(data?.rows ?? []).map((m) => (
                  <li key={m.id}>
                    <button type="button" className={`adm-msg ${selectedId === m.id ? 'is-active' : ''} ${m.status === 'new' ? 'is-unread' : ''}`} onClick={() => setSelectedId(m.id)} aria-current={selectedId === m.id}>
                      <span className="adm-msg-top"><strong>{m.name || 'Unknown sender'}</strong><span>{relativeTime(m.created_at)}</span></span>
                      <span className="adm-msg-subject">{m.subject || '(no subject)'}</span>
                      <span className="adm-msg-snippet">{m.message?.slice(0, 110)}</span>
                      <MessageStatusBadge status={m.status} />
                    </button>
                  </li>
                ))}
              </ul>
              {data && data.rows.length === 0 && <EmptyState icon={<Mail size={20} />} title="No messages" message={status !== 'all' || term ? 'No messages match these filters.' : 'Messages from the Contact Us form will appear here.'} />}
              {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
            </>
          )}
        </Panel>

        <Panel className="adm-inbox-detail">
          {!selected ? (
            <EmptyState icon={<MailOpen size={20} />} title="Select a message" message="Choose a message on the left to read it." />
          ) : (
            <article className="adm-msg-detail">
              <header>
                <h2>{selected.subject || '(no subject)'}</h2>
                <MessageStatusBadge status={selected.status} />
              </header>
              <p className="adm-msg-from"><strong>{selected.name || 'Unknown sender'}</strong> {selected.email && <>&lt;{selected.email}&gt;</>}</p>
              <p className="adm-muted adm-small">Received {formatDateTime(selected.created_at)}{selected.resolved_at ? ` · Resolved ${formatDateTime(selected.resolved_at)}` : ''}</p>
              <div className="adm-msg-body">{selected.message || <span className="adm-muted">(empty message)</span>}</div>
              <div className="adm-btn-row">
                {selected.email && <a className="adm-btn adm-btn-primary" href={`mailto:${encodeURIComponent(selected.email)}?subject=${encodeURIComponent(`Re: ${selected.subject ?? ''}`)}`}><Reply size={14} /> Reply by email</a>}
                {selected.status !== 'resolved'
                  ? <button type="button" className="adm-btn" disabled={busy} onClick={() => void setMessageStatus(selected, 'resolved')}><CheckCheck size={14} /> Mark resolved</button>
                  : <button type="button" className="adm-btn" disabled={busy} onClick={() => void setMessageStatus(selected, 'read')}>Reopen</button>}
                {selected.status !== 'new' && <button type="button" className="adm-btn" disabled={busy} onClick={() => void setMessageStatus(selected, 'new')}><Mail size={14} /> Mark unread</button>}
                <button type="button" className="adm-btn adm-btn-danger" disabled={busy} onClick={() => void remove(selected)}><Trash2 size={14} /> Delete</button>
              </div>
            </article>
          )}
        </Panel>
      </div>
    </>
  )
}
