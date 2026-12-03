# Job Lagbe — Support Messages (Contact Us replies)

Administrators can now reply to Contact Us messages from **Admin → Messages**. Signed-in users read and answer those replies
under **My messages** (applicant dashboard) or **Support messages** (recruiter dashboard). Email notifications are prepared, but they stay
switched off until you configure an email provider. Nothing ever claims an email was sent when it wasn't.

---

## What's included

**Admin → Messages (support inbox)**
- List with sender, email, subject, preview and date. Statuses: **New, In progress, Replied, Resolved**. A dot marks conversations
  that need attention, plus a "New follow-up" badge when the user replied and a "Guest" badge for senders who weren't signed in.
- Search (sender, email, subject), status filter (default: everything not resolved), date range, and sort by recent activity.
- A conversation view with the original message and every reply. You can send a reply, use **Send & resolve**, write follow-ups, mark as
  resolved or reopen (both confirmed), mark in progress or as new, or delete (confirmed).
- Opening a new message automatically marks it **In progress**, so other admins can see someone is handling it.
- Each admin reply shows its email state: "Email not sent", "Emailed", "Email failed" or "In-app only (email not set up)". There's a
  **Try emailing it** link to retry.

**Users (applicants and recruiters)**
- **My messages:** your conversations, their status ("Waiting for support", "Being reviewed", "Support replied", "Resolved"), a chat-style
  thread, follow-ups, and **New message**.
- Replying to a resolved conversation reopens it (it goes back to the admin queue as New).
- Applicants also get a notification ("Job Lagbe support replied…") that links to the conversation.
- Messages sent from the public **Contact Us** page while signed in are linked to the account automatically. The page tells signed-in
  users to look in My messages, and tells guests that the reply will come by email.

**Guests** (people who weren't signed in) keep the existing workflow. Their message is stored with the email they typed, only admins can
read it, and admins reply by email (with the Edge Function, or the **Open in email app** button).

---

## Step 1 — Run migration 007

Supabase Dashboard → **SQL Editor** → **New query** → paste `supabase/migrations/20261208_007_support_conversations.sql` → **Run**.
Then run `supabase/verify_support_conversations.sql`. Every row should say `ok`.

### What it changes and how the security works

| Change | Purpose |
|---|---|
| `contact_messages.user_id` | The owner of a message. **Set by the database** on insert to the signed-in user (or left empty for guests); anything the browser sends is ignored, so nobody can file a message under someone else's account. |
| `updated_at`, `last_reply_at`, `last_reply_by` | Sorting by activity and the "new follow-up" indicator. |
| Statuses `new / in_progress / replied / resolved` | Existing `read` rows are renamed to `in_progress` (same meaning). |
| `contact_message_replies` table | Every reply is a separate row, so the conversation is kept and the original message is never overwritten. `sender_role` is `admin` or `user` and is **set by the database functions**, never by the browser. |
| Policy `contact_messages_select_own` | Signed-in users read only messages whose `user_id` is their own. Guest messages have no owner, so guessing a message id returns nothing. |
| Policies on replies | Admins read all replies; users read replies only on their own messages (checked by `owns_contact_message()`). |
| **No insert permission on replies** | Replies can only be created through two functions: **`admin_reply_contact_message()`** (checks `is_admin()`, writes `sender_role = 'admin'`, sets status, notifies registered users, writes an audit-log row) and **`user_reply_contact_message()`** (checks the caller owns the conversation, writes `sender_role = 'user'`, puts the conversation back to New). A user therefore can't reply as an admin or reply to someone else's conversation. |
| Update guard trigger | Only admins can change a message's status. Nobody using the app can edit the original name, email, subject, text or owner. |
| Audit | Admin status changes, replies and deletions appear in **Admin → Audit logs**. |

Existing admin access (`admin_contact_messages_*` policies from migration 001) and the public contact form's insert permission are unchanged.

## Step 2 (optional) — Turn on email notifications

Replies work in-app without this step. To also email each admin reply to the sender (guests included):

1. Create a free account at **resend.com**, verify your sending domain, and create an API key.
2. In PowerShell, inside the project folder:

```powershell
npx supabase secrets set RESEND_API_KEY=your_key_here SUPPORT_FROM_EMAIL="Job Lagbe Support <support@yourdomain.com>" --project-ref YOUR_PROJECT_REF
```

```powershell
npx supabase functions deploy support-reply-email --project-ref YOUR_PROJECT_REF
```

The secrets live only on Supabase's servers and are never put in `VITE_` variables. The function re-checks that the caller is an admin, and claims each
reply (pending → sending) before sending, so a reply is never emailed twice. Until it is deployed and configured, replies show "Email not sent" /
"In-app only", and the admin is told that no email went out.

---

## Run and test (PowerShell)

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd run dev
```

```powershell
npm.cmd test
```

```powershell
npm.cmd run build
```

> Note: the untracked `src/design-preview/` folder (not part of this feature) currently imports files that don't exist yet, which makes
> `npm.cmd run build` stop at the TypeScript step. Finish or remove that folder before building locally. It isn't committed, so Vercel isn't affected.

### Testing checklist

**Contact form**
- [ ] Signed out: send a message → success says "We will reply to the email address you entered". The admin sees it with a **Guest** badge.
- [ ] Signed in as an applicant: send from Contact Us or Help & support → it appears in **My messages**.

**Admin**
- [ ] Open a new message → its status becomes In progress.
- [ ] Reply → the status becomes Replied; the thread shows the reply with its email state; the applicant gets a notification.
- [ ] Send a second reply → both replies are kept in order (conversation history).
- [ ] Mark resolved (confirm) → the user sees "Resolved". Reopen works. Delete asks for confirmation.
- [ ] Search and filters (status, dates) narrow the list.

**User**
- [ ] My messages lists only your own conversations, never other users' or guests' messages.
- [ ] Reply → appears as "You"; the admin inbox shows a "New follow-up" badge and status New.
- [ ] Reply to a resolved conversation → it reopens.

**Security (optional, advanced)**: signed in as a normal user, in the browser console on the site:
- [ ] `insert` into `contact_message_replies` → permission denied.
- [ ] Calling `admin_reply_contact_message` → "Administrator access required".
- [ ] Calling `user_reply_contact_message` with another person's message id → "Conversation not found".
- [ ] `update contact_messages set status='resolved'` → "Only administrators can change support messages".
- [ ] A recruiter or applicant opening `/#/admin/messages` → Access denied.

---

## Notes and limitations

- Guest messages stay admin-only, even if the guest later creates an account with the same email. (Linking them automatically could let
  someone claim another person's messages.)
- Email is off until Step 2 is done. Recruiters don't get an in-app notification for support replies yet (their notifications page
  shows only system notifications); they see replies in Support messages.
- Migration 003 (admin operations) is still not applied on your project; some admin pages show "Database setup required" until it is.
