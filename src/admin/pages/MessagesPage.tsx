import { useEffect, useState } from 'react'
import { CheckCheck, Loader2, Mail, MailOpen, RotateCcw, Send, Trash2, UserCheck, UserX } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, endOfDayIso, errorMessage, formatDateTime, ilikeOr, isMissingMigration, relativeTime, startOfDayIso } from '../lib'
import { Badge, DateInput, EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SearchBox, Toolbar } from '../../dashboard/ui'
import { SupportThread } from '../../dashboard/SupportThread'
import {
  adminReply, emailReply, fetchReplies, SUPPORT_COLUMNS, SUPPORT_STATUS, SupportStatusBadge, type SupportMessage, type SupportStatus,
} from '../../dashboard/support'

const MAX_REPLY = 5000

/** Admin support inbox: Contact Us messages with full conversation history and replies. */
export function MessagesPage() {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('open')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [asc, setAsc] = useState(false)
  const [page, setPage] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const term = useDebounced(search)

  const list = useAsync(async () => {
    let q = db().from('contact_messages').select(SUPPORT_COLUMNS, { count: 'exact' })
    if (cleanSearch(term)) q = q.or(ilikeOr(['name', 'email', 'subject'], term))
    if (status === 'open') q = q.neq('status', 'resolved')
    else if (status !== 'all') q = q.eq('status', status)
    if (from) q = q.gte('created_at', startOfDayIso(from))
    if (to) q = q.lte('created_at', endOfDayIso(to))
    const { data, count, error } = await q.order(asc ? 'created_at' : 'last_reply_at', { ascending: asc, nullsFirst: false }).order('created_at', { ascending: asc }).range(page * pageSize, page * pageSize + pageSize - 1)
    if (error) throw error
    return { rows: (data ?? []) as SupportMessage[], total: count ?? 0 }
  }, [term, status, from, to, asc, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }
  const selected = list.data?.rows.find((m) => m.id === selectedId) ?? null

  return (
    <>
      <PageHeader title="Support messages" description="Contact Us messages and replies. Replies appear in the sender's My messages page (signed-in users) and can also be emailed when email is set up." />
      <div className="adm-inbox">
        <Panel flush className="adm-inbox-list">
          <Toolbar>
            <SearchBox label="Search sender, email or subject" value={search} onChange={reset(setSearch)} placeholder="Sender, email or subject…" />
            <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'open', label: 'Open (not resolved)' }, { value: 'all', label: 'All' }, ...Object.entries(SUPPORT_STATUS).map(([value, m]) => ({ value, label: m.label }))]} />
            <DateInput label="From" value={from} onChange={reset(setFrom)} max={to || undefined} />
            <DateInput label="To" value={to} onChange={reset(setTo)} min={from || undefined} />
            <FilterSelect label="Sort" value={asc ? 'oldest' : 'recent'} onChange={(v) => reset(setAsc)(v === 'oldest')} options={[{ value: 'recent', label: 'Recent activity' }, { value: 'oldest', label: 'Oldest first' }]} />
          </Toolbar>
          {list.error ? (
            <div className="adm-pad"><ErrorBox error={list.error} onRetry={list.reload} />{isMissingMigration(list.error) && <p className="adm-muted adm-small">Conversations need migration 007 (see SUPPORT_MESSAGES_SETUP.md).</p>}</div>
          ) : (
            <>
              <ul className={`adm-msg-list ${list.loading ? 'is-loading' : ''}`}>
                {list.loading && !list.data && Array.from({ length: 5 }).map((_, i) => <li key={i} className="adm-msg-skel"><span className="adm-skel" /><span className="adm-skel" /></li>)}
                {(list.data?.rows ?? []).map((m) => {
                  const needsAttention = m.status === 'new'
                  return (
                    <li key={m.id}>
                      <button type="button" className={`adm-msg ${selectedId === m.id ? 'is-active' : ''} ${needsAttention ? 'is-unread' : ''}`} onClick={() => setSelectedId(m.id)} aria-current={selectedId === m.id}>
                        <span className="adm-msg-top"><strong>{m.name || 'Unknown sender'}</strong><span>{relativeTime(m.last_reply_at ?? m.created_at)}</span></span>
                        <span className="adm-msg-subject">{needsAttention && <span className="adm-dot" aria-label="Needs attention" />}{m.subject || '(no subject)'}</span>
                        <span className="adm-msg-snippet">{m.email} · {m.message?.slice(0, 80)}</span>
                        <span className="adm-inline-badges">
                          <SupportStatusBadge status={m.status} />
                          {m.last_reply_by === 'user' && m.status === 'new' && <Badge tone="amber">New follow-up</Badge>}
                          {!m.user_id && <Badge>Guest</Badge>}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {list.data && list.data.rows.length === 0 && <EmptyState icon={<Mail size={20} />} title="No messages" message={status === 'open' ? 'Nothing waiting — every conversation is resolved.' : 'No messages match these filters.'} />}
              {list.data && <Pagination page={page} pageSize={pageSize} total={list.data.total} onPage={setPage} />}
            </>
          )}
        </Panel>

        <Panel className="adm-inbox-detail">
          {!selected ? <EmptyState icon={<MailOpen size={20} />} title="Select a conversation" message="Choose a message on the left to read it and reply." />
            : <Conversation key={selected.id} message={selected} onDeleted={() => setSelectedId(null)} />}
        </Panel>
      </div>
    </>
  )
}

function Conversation({ message, onDeleted }: { message: SupportMessage; onDeleted: () => void }) {
  const admin = useAdmin()
  const replies = useAsync(() => fetchReplies(message.id), [message.id, admin.refreshKey])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [busy, setBusy] = useState(false)

  // Opening a new message marks it "in progress" so other admins see it is being handled.
  useEffect(() => {
    if (message.status === 'new' && message.last_reply_by !== 'user') void setStatus('in_progress', true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message.id])

  async function setStatus(next: SupportStatus, quiet = false) {
    if (busy) return
    if (!quiet && (next === 'resolved' || message.status === 'resolved')) {
      const { confirmed } = await admin.confirm(next === 'resolved'
        ? { title: 'Mark as resolved', message: 'Close this conversation? The sender sees it as resolved. They can still reply, which reopens it.', confirmLabel: 'Mark resolved' }
        : { title: 'Reopen conversation', message: 'Move this conversation back to the open queue?', confirmLabel: 'Reopen' })
      if (!confirmed) return
    }
    setBusy(true)
    try {
      const patch: Record<string, unknown> = { status: next }
      if (next !== 'new' && !message.read_at) patch.read_at = new Date().toISOString()
      const { data, error } = await db().from('contact_messages').update(patch).eq('id', message.id).select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('The update was not permitted.')
      if (!quiet) admin.toast(`Marked as ${SUPPORT_STATUS[next].label.toLowerCase()}.`, 'success')
      admin.notifyChanged()
    } catch (e) {
      admin.toast(`Could not update status: ${errorMessage(e)}`, 'error')
    } finally { setBusy(false) }
  }

  const send = async (resolve: boolean) => {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    try {
      await admin.ensureAdmin()
      const replyId = await adminReply(message.id, body, resolve)
      setText('')
      const email = await emailReply(replyId)
      const where = message.user_id ? 'It is visible in their My messages page' : 'This sender is a guest, so they only see replies by email'
      if (email.status === 'sent') admin.toast(`Reply sent and emailed to ${message.email}.`, 'success')
      else admin.toast(`Reply saved. ${where}. ${email.message}`, message.user_id ? 'info' : 'error')
      admin.notifyChanged()
      replies.reload()
    } catch (e) {
      admin.toast(`The reply was not sent: ${errorMessage(e)}`, 'error')
    } finally { setSending(false) }
  }

  const retryEmail = async (replyId: string) => {
    const r = await emailReply(replyId)
    admin.toast(r.status === 'sent' ? 'Reply emailed.' : r.message, r.status === 'sent' ? 'success' : 'info')
    replies.reload()
  }

  const remove = async () => {
    const { confirmed } = await admin.confirm({ title: 'Delete conversation', message: `Permanently delete “${message.subject || '(no subject)'}” and all its replies? This cannot be undone.`, confirmLabel: 'Delete', danger: true })
    if (!confirmed) return
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const { error, count } = await db().from('contact_messages').delete({ count: 'exact' }).eq('id', message.id)
      if (error) throw error
      if (!count) throw new Error('The delete was not permitted.')
      admin.toast('Conversation deleted.', 'success')
      admin.notifyChanged()
      onDeleted()
    } catch (e) {
      admin.toast(`Could not delete: ${errorMessage(e)}`, 'error')
    } finally { setBusy(false) }
  }

  const unsentEmail = (replies.data ?? []).filter((r) => r.sender_role === 'admin' && ['pending', 'failed', 'not_configured'].includes(r.email_status)).slice(-1)[0]

  return (
    <article className="adm-msg-detail">
      <header>
        <h2>{message.subject || '(no subject)'}</h2>
        <SupportStatusBadge status={message.status} />
      </header>
      <p className="adm-msg-from">
        <strong>{message.name || 'Unknown sender'}</strong> {message.email && <>&lt;{message.email}&gt;</>}{' '}
        {message.user_id
          ? <button type="button" className="adm-link adm-small" onClick={() => admin.openUser(message.user_id!)}><UserCheck size={12} /> Registered user</button>
          : <span className="adm-muted adm-small"><UserX size={12} className="adm-inline-icon" />Guest — replies reach them only by email</span>}
      </p>
      <p className="adm-muted adm-small">Received {formatDateTime(message.created_at)}{message.resolved_at ? ` · Resolved ${formatDateTime(message.resolved_at)}` : ''}</p>

      {replies.error ? <ErrorBox error={replies.error} onRetry={replies.reload} />
        : replies.loading && !replies.data ? <div className="adm-drawer-loading"><span className="adm-skel" /></div>
        : <SupportThread message={message} replies={replies.data ?? []} viewer="admin" />}

      {unsentEmail && (
        <p className="adm-callout adm-small"><Mail size={14} /><span>Your last reply was not emailed{unsentEmail.email_error ? ` (${unsentEmail.email_error})` : ''}. <button type="button" className="adm-link" onClick={() => void retryEmail(unsentEmail.id)}>Try emailing it</button></span></p>
      )}

      <form className="adm-form adm-reply-form" onSubmit={(e) => { e.preventDefault(); void send(false) }}>
        <label className="adm-field" htmlFor="admin-reply">
          <span>Reply to {message.name || 'sender'}</span>
          <textarea id="admin-reply" rows={5} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_REPLY} disabled={sending} placeholder="Write your reply…" />
        </label>
        <span className="adm-muted adm-small">{text.length.toLocaleString()}/{MAX_REPLY.toLocaleString()}</span>
        <div className="adm-btn-row">
          <button type="submit" className="adm-btn adm-btn-primary" disabled={sending || !text.trim()}>{sending ? <><Loader2 size={14} className="adm-spin" /> Sending…</> : <><Send size={14} /> Send reply</>}</button>
          <button type="button" className="adm-btn" disabled={sending || !text.trim()} onClick={() => void send(true)}><CheckCheck size={14} /> Send & resolve</button>
          {message.email && <a className="adm-btn adm-btn-ghost" href={`mailto:${encodeURIComponent(message.email)}?subject=${encodeURIComponent(`Re: ${message.subject ?? ''}`)}`}><Mail size={14} /> Open in email app</a>}
        </div>
      </form>

      <div className="adm-btn-row adm-btn-row-tight">
        {message.status !== 'resolved'
          ? <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => void setStatus('resolved')}><CheckCheck size={13} /> Mark resolved</button>
          : <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => void setStatus('in_progress')}><RotateCcw size={13} /> Reopen</button>}
        {message.status !== 'in_progress' && message.status !== 'resolved' && <button type="button" className="adm-btn adm-btn-sm" disabled={busy} onClick={() => void setStatus('in_progress')}>Mark in progress</button>}
        {message.status !== 'new' && message.status !== 'resolved' && <button type="button" className="adm-btn adm-btn-sm adm-btn-ghost" disabled={busy} onClick={() => void setStatus('new')}>Mark as new</button>}
        <button type="button" className="adm-btn adm-btn-sm adm-btn-danger" disabled={busy} onClick={() => void remove()}><Trash2 size={13} /> Delete</button>
      </div>
    </article>
  )
}
