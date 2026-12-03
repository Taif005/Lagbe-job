import { useState, type FormEvent } from 'react'
import { CheckCircle2, Loader2, MessageSquarePlus, MessagesSquare, Send } from 'lucide-react'
import { useAsync } from './hooks'
import { db, errorMessage, formatDateTime, isMissingMigration, relativeTime } from './lib'
import type { ToastType } from './hooks'
import { EmptyState, ErrorBox, PageHeader, Panel } from './ui'
import { SupportThread } from './SupportThread'
import { fetchReplies, SUPPORT_COLUMNS, SupportStatusBadge, userReply, type SupportMessage } from './support'

type Props = {
  userId: string
  userName: string | null
  userEmail: string | null
  toast: (message: string, type?: ToastType) => void
}

/**
 * A signed-in user's support conversations (applicant and recruiter
 * dashboards). Row Level Security returns only messages whose user_id is the
 * caller, so other people's and guests' conversations are never visible.
 */
export function MySupportMessages({ userId, userName, userEmail, toast }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  const [version, setVersion] = useState(0)

  const list = useAsync(async () => {
    const { data, error } = await db().from('contact_messages').select(SUPPORT_COLUMNS).eq('user_id', userId).order('created_at', { ascending: false }).limit(100)
    if (error) throw error
    return (data ?? []) as SupportMessage[]
  }, [userId, version])

  const selected = list.data?.find((m) => m.id === selectedId) ?? null

  if (list.error && isMissingMigration(list.error)) {
    return (
      <>
        <PageHeader title="My messages" />
        <ErrorBox error={list.error} onRetry={list.reload} />
        <p className="adm-muted adm-small">Support conversations will be available after the site administrator applies migration 007.</p>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="My messages"
        description="Your conversations with Job Lagbe support. Replies from our team appear here; you can answer them at any time."
        actions={<button type="button" className="adm-btn adm-btn-primary" onClick={() => { setComposing(true); setSelectedId(null) }}><MessageSquarePlus size={14} /> New message</button>}
      />
      <div className="adm-inbox">
        <Panel flush className="adm-inbox-list">
          {list.error ? <div className="adm-pad"><ErrorBox error={list.error} onRetry={list.reload} /></div> : (
            <>
              <ul className={`adm-msg-list ${list.loading ? 'is-loading' : ''}`}>
                {list.loading && !list.data && Array.from({ length: 3 }).map((_, i) => <li key={i} className="adm-msg-skel"><span className="adm-skel" /><span className="adm-skel" /></li>)}
                {(list.data ?? []).map((m) => {
                  const newReply = m.last_reply_by === 'admin' && m.status === 'replied'
                  return (
                    <li key={m.id}>
                      <button type="button" className={`adm-msg ${selectedId === m.id ? 'is-active' : ''} ${newReply ? 'is-unread' : ''}`} onClick={() => { setSelectedId(m.id); setComposing(false) }} aria-current={selectedId === m.id}>
                        <span className="adm-msg-top"><strong>{m.subject || '(no subject)'}</strong><span>{relativeTime(m.last_reply_at ?? m.created_at)}</span></span>
                        <span className="adm-msg-snippet">{m.last_reply_by === 'admin' ? 'Support replied' : m.last_reply_by === 'user' ? 'You replied' : 'Sent'} · {formatDateTime(m.last_reply_at ?? m.created_at)}</span>
                        <SupportStatusBadge status={m.status} audience="user" />
                      </button>
                    </li>
                  )
                })}
              </ul>
              {list.data && list.data.length === 0 && (
                <EmptyState icon={<MessagesSquare size={20} />} title="No messages yet" message="Have a question or problem? Send us a message and our team will reply here."
                  action={<button type="button" className="adm-btn adm-btn-sm adm-btn-primary" onClick={() => setComposing(true)}>Write a message</button>} />
              )}
            </>
          )}
        </Panel>
        <Panel className="adm-inbox-detail">
          {composing ? (
            <NewMessage userName={userName} userEmail={userEmail} toast={toast} onSent={(id) => { setComposing(false); setVersion((v) => v + 1); setSelectedId(id) }} onCancel={() => setComposing(false)} />
          ) : selected ? (
            <UserConversation key={selected.id} message={selected} toast={toast} onChanged={() => setVersion((v) => v + 1)} />
          ) : (
            <EmptyState icon={<MessagesSquare size={20} />} title="Select a conversation" message="Choose a conversation on the left, or start a new message." />
          )}
        </Panel>
      </div>
      <p className="adm-muted adm-small adm-footnote">Messages you sent from the public Contact Us page while signed out aren't linked to your account; our team replies to those by email.</p>
    </>
  )
}

function UserConversation({ message, toast, onChanged }: { message: SupportMessage; toast: Props['toast']; onChanged: () => void }) {
  const replies = useAsync(() => fetchReplies(message.id), [message.id])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const resolved = message.status === 'resolved'

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    try {
      await userReply(message.id, body)
      setText('')
      toast(resolved ? 'Message sent. The conversation has been reopened.' : 'Message sent to Job Lagbe support.', 'success')
      replies.reload()
      onChanged()
    } catch (err) {
      toast(`Your message was not sent: ${errorMessage(err)}`, 'error')
    } finally { setSending(false) }
  }

  return (
    <article className="adm-msg-detail">
      <header>
        <h2>{message.subject || '(no subject)'}</h2>
        <SupportStatusBadge status={message.status} audience="user" />
      </header>
      <p className="adm-muted adm-small">Started {formatDateTime(message.created_at)}{message.last_reply_at ? ` · last activity ${relativeTime(message.last_reply_at)}` : ''}</p>
      {resolved && <p className="adm-callout adm-small"><CheckCircle2 size={14} /><span>This conversation was marked resolved{message.resolved_at ? ` on ${formatDateTime(message.resolved_at)}` : ''}. If you still need help, reply below and it will be reopened.</span></p>}
      {replies.error ? <ErrorBox error={replies.error} onRetry={replies.reload} />
        : replies.loading && !replies.data ? <div className="adm-drawer-loading"><span className="adm-skel" /></div>
        : (
          <>
            <SupportThread message={message} replies={replies.data ?? []} viewer="user" />
            {(replies.data ?? []).every((r) => r.sender_role !== 'admin') && <p className="adm-muted adm-small">Our team hasn't replied yet. You'll get a notification when they do.</p>}
          </>
        )}
      <form className="adm-form adm-reply-form" onSubmit={send}>
        <label className="adm-field" htmlFor="user-reply">
          <span>{resolved ? 'Reply to reopen' : 'Reply'}</span>
          <textarea id="user-reply" rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} disabled={sending} placeholder="Write a follow-up…" />
        </label>
        <div className="adm-btn-row">
          <button type="submit" className="adm-btn adm-btn-primary" disabled={sending || !text.trim()}>{sending ? <><Loader2 size={14} className="adm-spin" /> Sending…</> : <><Send size={14} /> Send</>}</button>
        </div>
      </form>
    </article>
  )
}

function NewMessage({ userName, userEmail, toast, onSent, onCancel }: { userName: string | null; userEmail: string | null; toast: Props['toast']; onSent: (id: string) => void; onCancel: () => void }) {
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending) return
    if (subject.trim().length < 3) { setError('Add a short subject (at least 3 characters).'); return }
    if (message.trim().length < 10) { setError('Describe your question in at least 10 characters.'); return }
    if (!userEmail) { setError('Your account email is not available. Please use the Contact Us page.'); return }
    setError('')
    setSending(true)
    try {
      // The database links this message to your account automatically (user_id is set server-side).
      const { data, error: err } = await db().from('contact_messages')
        .insert({ name: userName || 'Job Lagbe user', email: userEmail, subject: subject.trim().slice(0, 150), message: message.trim().slice(0, 5000) })
        .select('id').single()
      if (err) throw err
      toast('Message sent. Our team will reply here.', 'success')
      onSent(data.id as string)
    } catch (err) {
      setError(`Your message was not sent: ${errorMessage(err)}`)
    } finally { setSending(false) }
  }

  return (
    <form className="adm-form" onSubmit={submit} noValidate>
      <h2 className="adm-h3">New message to Job Lagbe support</h2>
      <p className="adm-muted adm-small">Sent as {userName || 'you'} ({userEmail}). Replies appear here.</p>
      <label className="adm-field"><span>Subject</span><input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} /></label>
      <label className="adm-field"><span>Message</span><textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={5000} /></label>
      {error && <span className="adm-field-error" role="alert">{error}</span>}
      <div className="adm-btn-row">
        <button type="submit" className="adm-btn adm-btn-primary" disabled={sending}>{sending ? <><Loader2 size={14} className="adm-spin" /> Sending…</> : <><Send size={14} /> Send message</>}</button>
        <button type="button" className="adm-btn" onClick={onCancel} disabled={sending}>Cancel</button>
      </div>
    </form>
  )
}
