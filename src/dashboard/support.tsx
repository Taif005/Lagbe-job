import { db } from './lib'
import { Badge, type Tone } from './ui'

/* Shared by the admin support inbox and users' "My messages" pages.
 * Database: contact_messages + contact_message_replies
 * (supabase/migrations/20261208_007_support_conversations.sql). */

export type SupportStatus = 'new' | 'in_progress' | 'replied' | 'resolved'

export type SupportMessage = {
  id: string
  name: string | null
  email: string | null
  subject: string | null
  message: string | null
  created_at: string
  status: SupportStatus | string | null
  user_id?: string | null
  read_at?: string | null
  resolved_at?: string | null
  last_reply_at?: string | null
  last_reply_by?: 'admin' | 'user' | null
}

export type SupportReply = {
  id: string
  message_id: string
  sender_id: string | null
  sender_role: 'admin' | 'user'
  body: string
  email_status: string
  email_sent_at: string | null
  email_error: string | null
  created_at: string
}

export const SUPPORT_STATUS: Record<SupportStatus, { label: string; tone: Tone; userLabel: string }> = {
  new: { label: 'New', tone: 'amber', userLabel: 'Waiting for support' },
  in_progress: { label: 'In progress', tone: 'blue', userLabel: 'Being reviewed' },
  replied: { label: 'Replied', tone: 'olive', userLabel: 'Support replied' },
  resolved: { label: 'Resolved', tone: 'green', userLabel: 'Resolved' },
}

export function SupportStatusBadge({ status, audience = 'admin' }: { status: string | null | undefined; audience?: 'admin' | 'user' }) {
  const m = SUPPORT_STATUS[(status ?? '') as SupportStatus]
  if (!m) return <Badge>{status === 'read' ? 'In progress' : status || '—'}</Badge>
  return <Badge tone={m.tone}>{audience === 'user' ? m.userLabel : m.label}</Badge>
}

export const EMAIL_STATUS_LABEL: Record<string, string> = {
  pending: 'Email not sent',
  sending: 'Sending email…',
  sent: 'Emailed',
  failed: 'Email failed',
  not_configured: 'In-app only (email not set up)',
  not_applicable: '',
}

export const SUPPORT_COLUMNS = 'id, name, email, subject, message, created_at, status, user_id, read_at, resolved_at, last_reply_at, last_reply_by'

export async function fetchReplies(messageId: string): Promise<SupportReply[]> {
  const { data, error } = await db().from('contact_message_replies').select('*').eq('message_id', messageId).order('created_at')
  if (error) throw error
  return (data ?? []) as SupportReply[]
}

export async function adminReply(messageId: string, body: string, resolve: boolean): Promise<string> {
  const { data, error } = await db().rpc('admin_reply_contact_message', { p_message_id: messageId, p_body: body, p_resolve: resolve })
  if (error) throw error
  return data as string
}

export async function userReply(messageId: string, body: string): Promise<string> {
  const { data, error } = await db().rpc('user_reply_contact_message', { p_message_id: messageId, p_body: body })
  if (error) throw error
  return data as string
}

export type EmailOutcome = { status: 'sent' | 'not_configured' | 'unavailable' | 'failed' | 'already_handled'; message: string }

/** Ask the optional support-reply-email Edge Function to email an admin reply. Never throws. */
export async function emailReply(replyId: string): Promise<EmailOutcome> {
  try {
    const { data, error } = await db().functions.invoke('support-reply-email', { body: { replyId } })
    if (error) {
      const ctx = (error as { context?: unknown }).context
      if (ctx instanceof Response && ctx.status !== 404) {
        let msg = `HTTP ${ctx.status}`
        try { msg = ((await ctx.clone().json()) as { error?: string }).error ?? msg } catch { /* ignore */ }
        return { status: 'failed', message: msg }
      }
      return { status: 'unavailable', message: 'The email function is not deployed, so no email was sent.' }
    }
    const d = data as { ok?: boolean; status?: EmailOutcome['status']; message?: string }
    if (d?.ok) return { status: 'sent', message: 'The reply was emailed.' }
    return { status: d?.status ?? 'failed', message: d?.message ?? 'The email was not sent.' }
  } catch {
    return { status: 'unavailable', message: 'The email function could not be reached, so no email was sent.' }
  }
}
