# In-app interview notifications

Applicants get an **in-app** notification (no email, no paid service) when a
recruiter or admin:

| Action | Notification |
|---|---|
| Schedules an interview | "Interview scheduled for … on <time>. Online: … / Location: …" (unchanged) |
| Changes the date/time | **"Interview Rescheduled:** Your interview for "<job>" at <company> has moved from <old time> to <new time>. …" |
| Changes only the link, location or instructions | "Interview Details Updated: … is still on <time>. …" |
| Saves with nothing changed | nothing is saved and no notification is created |
| Cancels the interview | "Your interview for … on <time> has been cancelled. Reason: …" (unchanged) |
| Save fails (validation, overlap, not your job) | nothing is saved and no notification is created |

The notification is created by the database function in the same transaction as
the interview change, so either both happen or neither does. Browsers cannot
create notifications themselves. Recruiters can only reschedule interviews for
their own jobs. Applicants can only read their own notifications and mark them as read.

The applicant sees it under **Notifications**, with the unread count on the bell
and in the sidebar. If they have the site open, it appears within a second or
two (Supabase Realtime) as a pop-up message plus an updated count. It is stored
in the database, so it is still there after a refresh or a later login.

## Step 1 — run migration 009

Supabase Dashboard → **SQL Editor** → New query. Paste the whole file and click **Run**:

```powershell
notepad "E:\Job Hunt\job-hunt-frontend\supabase\migrations\20261210_009_interview_reschedule_notifications.sql"
```

## Step 2 — verify

Run this file the same way. Every row should say **ok**:

```powershell
notepad "E:\Job Hunt\job-hunt-frontend\supabase\verify_interview_notifications.sql"
```

## Step 3 — test with two accounts

Use two different browsers (for example Chrome and Edge), or one normal window and one private window, so both accounts stay signed in.

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd run dev
```

1. **Applicant window:** sign in as the applicant who applied to one of the recruiter's jobs. Stay on any dashboard page.
2. **Recruiter window:** Interviews (or open the application) → schedule an interview for that applicant.
   The applicant window shows a pop-up, and the bell count goes up.
3. **Recruiter:** click **Reschedule**, change the date or time, and click **Save new time**.
   The applicant gets "Interview Rescheduled: … moved from <old> to <new> …".
4. **Recruiter:** open Reschedule again and click **Save new time** without changing anything.
   The recruiter sees "No changes to save", and the applicant gets nothing.
5. **Recruiter:** change only the meeting link → the applicant gets "Interview Details Updated".
6. **Recruiter:** cancel the interview → the applicant gets the cancellation notice.
7. **Applicant:** open Notifications → click **Mark read** → the count goes down.
   Refresh the page or sign out and back in: the notifications are still there.

If the pop-up does not appear live, check that the verify script says
"notifications in Realtime publication: ok". The count still updates when the
applicant switches back to the tab.
