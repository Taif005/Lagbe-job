import { Headset, Mail, User } from 'lucide-react'
import { formatDateTime } from './lib'
import { EMAIL_STATUS_LABEL, type SupportMessage, type SupportReply } from './support'

/**
 * A support conversation: the original message followed by every reply.
 * `viewer` decides which side is "you". Text is rendered as plain text (React
 * escapes it), with line breaks preserved.
 */
export function SupportThread({ message, replies, viewer }: { message: SupportMessage; replies: SupportReply[]; viewer: 'admin' | 'user' }) {
  const items = [
    { key: `m-${message.id}`, role: 'user' as const, body: message.message ?? '', at: message.created_at, reply: null as SupportReply | null },
    ...replies.map((r) => ({ key: r.id, role: r.sender_role, body: r.body, at: r.created_at, reply: r })),
  ]
  return (
    <ol className="adm-thread" aria-label="Conversation">
      {items.map((it) => {
        const mine = (viewer === 'admin' && it.role === 'admin') || (viewer === 'user' && it.role === 'user')
        const who = it.role === 'admin' ? (viewer === 'admin' ? 'Support (admin)' : 'Job Lagbe support') : (viewer === 'user' ? 'You' : message.name || 'Sender')
        const email = it.reply && it.role === 'admin' && viewer === 'admin' ? EMAIL_STATUS_LABEL[it.reply.email_status] : ''
        return (
          <li key={it.key} className={`adm-bubble ${it.role === 'admin' ? 'is-admin' : 'is-user'} ${mine ? 'is-mine' : ''}`}>
            <div className="adm-bubble-head">
              <span className="adm-bubble-icon" aria-hidden="true">{it.role === 'admin' ? <Headset size={13} /> : <User size={13} />}</span>
              <strong>{who}</strong>
              <time dateTime={it.at}>{formatDateTime(it.at)}</time>
            </div>
            <p className="adm-bubble-body">{it.body || <em className="adm-muted">(empty message)</em>}</p>
            {email && (
              <span className={`adm-bubble-email adm-email-${it.reply?.email_status}`} title={it.reply?.email_error ?? undefined}>
                <Mail size={11} /> {email}{it.reply?.email_status === 'sent' && it.reply.email_sent_at ? ` · ${formatDateTime(it.reply.email_sent_at)}` : ''}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
