# Job Lagbe — Recruiter Dashboard Setup

The recruiter dashboard is now a full recruitment workspace. Recruiters land on it automatically after signing
in, or can open it at `https://lagbe-job.vercel.app/#/recruiter/overview`.

> **One manual step is required:** run the SQL migration below in Supabase. Until then, job posting and the job
> list work, but statistics, shortlisting, status changes, interviews and history show a "database update" message.

---

## What recruiters can do

| Section | Features |
|---|---|
| **Overview** | Real totals for *their own* jobs: posted / active / draft / closed, applications (and last 7 days), new, shortlisted, interviews scheduled / upcoming / this week. Latest applicants, upcoming interviews, per-job pipeline table, quick actions. |
| **My jobs** | Search, status filter, sort, pagination. Preview, edit, publish, close, reopen, unpublish, view applicants, delete (only jobs with **no** applications). |
| **Post a job** | Title, company, location, salary range, deadline, description with live preview. Validation for required fields, lengths, salary min ≤ max, and deadline (active jobs need a future deadline). Publish or save as draft. Statuses are only `draft`, `active`, `closed`. |
| **Applicants** | Everyone who applied to the recruiter's jobs: photo, headline, location, skills, job, date, status, resume availability. Search by name, filter by job / status / date, sort, paginate. One-click **Shortlist**. |
| **Shortlisted** | Shortlisted candidates (optionally plus interview stage), with remove-from-shortlist and schedule-interview shortcuts. |
| **Application panel** | Full applicant profile, **View / Download resume** (60-second signed link), status actions (Mark reviewed, Shortlist, Remove from shortlist, Schedule interview, Hire, Reject, Reopen), interviews for this application, and a recorded **history timeline**. |
| **Interviews** | Upcoming / Past / All, search, job and status filters. Schedule, reschedule, cancel (with reason), mark completed or no-show. |
| **Notifications** | The recruiter's own notifications (e.g. "New application received"). Mark read / mark all read. |
| **Company profile** | Name, designation, phone, company name, location, website, logo URL, description — with validation and live preview. Role can never be changed here. |
| **Settings** | Rows per page, sidebar preference, password reset email, system checks. |

Applicants also gained two panels on their dashboard: **My interviews** (time in their own timezone, meeting link or
location, instructions) and **Notifications** (shortlisted, interview scheduled / rescheduled / cancelled, hired,
not selected). Their application cards now show readable status names.

### The application workflow

```
Submitted (shown as "New") → Reviewed → Shortlisted → Interview → Hired
                                  ↘──────────────↘──────────↘→ Rejected
```

- **Interview** is set automatically when an interview is scheduled (it cannot be chosen by hand).
- **Rejected/Hired** can be reopened (back to Reviewed) if a mistake was made.
- Every change affects **only that one application** — the same person's applications to other jobs are untouched.
- Applicants are notified (in-app only) when they are reviewed, shortlisted, hired, rejected, or when an interview is
  scheduled, rescheduled or cancelled. Removing someone from the shortlist does not notify them.
- **No email or SMS is sent.** The dashboard never claims otherwise.

### Timezones
Interview times are entered in the recruiter's device timezone (shown on the form, e.g. `Asia/Dhaka`) and stored as an
exact moment in time. Everyone sees the time converted to their own device timezone with the zone abbreviation;
notification text states the timezone used when scheduling.

---

## Step 1 — Run the migration (required)

The admin migration must already be applied (it is on your project).

1. Supabase Dashboard → your project → **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261203_002_recruiter_workflow.sql` in VS Code, copy everything, paste, click **Run**.
3. You should see "Success". If a message says some *legacy values* were kept, that is fine — it means existing rows
   used a status not in the new list, and it was kept allowed so nothing breaks.

It is safe to run more than once and does not delete or rewrite data.

### What it changes and why

| Change | Why |
|---|---|
| `applications.status` allowed values: `submitted, reviewed, shortlisted, interview, hired, rejected` (plus any value already in your data) | Shortlisting and a real hiring pipeline. Your table had no workflow before — the app only ever wrote `submitted`. |
| New `interviews` columns: `ends_at`, `interview_mode` (online / in_person), `meeting_url`, `location`, `notes`, `timezone`, `created_by`, `updated_at`, `cancelled_at`, `cancel_reason`; statuses `scheduled, completed, cancelled, no_show`; end must be after start; **one scheduled interview per application** | The existing table only had a date and a status. |
| New table `application_events` | Real, timestamped history. Nothing is invented: applications from before this migration show "Application received" (their real `applied_at`) plus a note that earlier changes weren't recorded. |
| Trigger `jobs_guard` | A recruiter can only create jobs as themselves and only edit/delete **their own** jobs — even if they tamper with IDs in a request. Jobs with applications can't be deleted (close them instead). Suspended recruiters can't post. |
| Trigger `applications_guard` | Applicants can only apply as themselves, only to **active** jobs, and always start as `submitted`. After submission, job/applicant/resume/date can't be changed. Only the job's recruiter (or an admin) can change the status. |
| Trigger `applications_history` | Records each status change and tells the recruiter when a new application arrives. |
| Notifications: users can **read and mark-read only their own**; nobody can insert/delete from the browser | New notifications are created only by the trusted functions, so they can't be faked. |
| RLS policies `recruiter_view_applicant_profiles`, `recruiter_view_job_applications`, `recruiter_view_attached_resumes`, `interviews_participants_select`, `application_events_recruiter_select` | Recruiters see applicant profiles, applications, interviews and history **only for their own jobs**. |
| Storage policy `recruiter_read_attached_resume_files` | Recruiters can open a resume file **only if it is the resume attached (`resume_id`) to an application for their job**. Not the applicant's other resumes, and not by guessing a storage path. The bucket stays private. |
| Functions `recruiter_set_application_status`, `recruiter_schedule_interview`, `recruiter_reschedule_interview`, `recruiter_set_interview_status`, `recruiter_delete_job`, `recruiter_dashboard_stats` | Each re-checks that the caller is an active recruiter who owns the job, validates input (future time, end after start, valid https link for online, location for in-person, real timezone, overlap check), then writes the change + history + notification **in one transaction** — either everything is saved or nothing is. |

## Step 2 — Verify

1. SQL Editor → New query → paste `supabase/verify_recruiter_setup.sql` → **Run**.
2. The first result rows should all say `ok`.
3. The second result lists **every policy** on the relevant tables. Policies are combined with OR, so if you created an
   older, broader policy earlier (for example one that lets recruiters read *all* resumes or *all* files in the
   `resumes` bucket), it still applies. Look for policies whose `qual` does not mention `recruiter_id`, `auth.uid()` or
   one of the new helper functions, and remove them only if you are sure nothing else needs them.
4. In the app: Recruiter dashboard → **Settings → System checks** should be all green.

---

## Run, build, deploy (PowerShell)

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd install
```

```powershell
npm.cmd run dev
```

```powershell
npm.cmd run build
```

No new npm packages and no new environment variables. Deploy by pushing to `main`; Vercel builds automatically:

```powershell
git add -A
```

```powershell
git commit -m "Add recruiter recruitment workflow"
```

```powershell
git push origin main
```

Run the migration before (or right after) deploying.

---

## Testing checklist

Use two recruiter accounts (A and B) and two applicant accounts.

**Access**
- [ ] Logged out → `/#/recruiter/jobs` shows the recruiter login with a message.
- [ ] Applicant or admin account → `/#/recruiter/overview` shows **Access denied**.
- [ ] Suspended recruiter → Access denied, and cannot post jobs.

**Jobs**
- [ ] A posts a job as draft, edits it, publishes it; it appears on the public home page.
- [ ] Validation: empty title, description under 30 characters, max salary < min salary, past deadline on publish.
- [ ] A closes the job → disappears from the home page; applications remain visible to A. Reopen works.
- [ ] Delete is disabled for a job with applications; works (after typing DELETE) for one without.
- [ ] B cannot see or edit A's jobs (B's lists never show them; a direct API update returns "You can only edit your own jobs").

**Applicants & resumes**
- [ ] Applicant applies to A's job (with a resume) → A gets a "New application" notification.
- [ ] A sees the applicant; B does not.
- [ ] View opens the PDF; Download saves it; the link stops working after ~60 seconds.
- [ ] An old application with no resume shows "No resume was attached to this application" (no newer resume is substituted).
- [ ] If the applicant later uploads another resume, A still sees only the one attached to the application.

**Workflow**
- [ ] Shortlist from the list → badge updates, Overview "Shortlisted" increases, the applicant gets a notification.
- [ ] Refresh the page → still shortlisted. History timeline shows "New → Shortlisted" with a time.
- [ ] Remove from shortlist → Reviewed (no applicant notification). Reject asks for confirmation.
- [ ] The same applicant's application to another job keeps its own status.

**Interviews**
- [ ] Schedule: past time, end before start, missing link (online) or location (in person) are rejected.
- [ ] Scheduling a second interview for the same application is refused ("Reschedule it instead").
- [ ] Overlapping time with another of your interviews asks "Schedule anyway?".
- [ ] Application moves to "Interview"; applicant sees it under **My interviews** and gets a notification.
- [ ] Reschedule and cancel (with reason) → applicant notified; history updated.
- [ ] After the start time, "Mark completed" / "No-show" become available.

**Regression**
- [ ] Applicant: register, login, profile, apply, saved jobs, resume upload/view/delete still work.
- [ ] Admin dashboard still loads and works.
- [ ] Phone-width screen: sidebar menu, tables and dialogs are usable without sideways page scrolling.

---

## Limitations / manual configuration

- **The migration must be run manually** — nothing was changed in your Supabase project by this code.
- I could not read your existing RLS policies or constraints (that needs the secret key). The migration detects and
  safely widens existing CHECK constraints itself, and adds new policies alongside yours. Review older policies with
  the verify script (Step 2).
- **No email/SMS**: notifications are in-app only. Sending email would need an email provider (e.g. Resend) and an
  Edge Function — not set up.
- **Company logo upload** isn't available: there is no public Storage bucket for logos. Recruiters paste an image URL.
  To add uploads later, create a public `company-logos` bucket with an insert policy limited to
  `(storage.foldername(name))[1] = auth.uid()::text`.
- Job salary has no currency field (the existing schema has none).
- Interview overlap detection only checks the recruiter's own interviews (not the applicant's other interviews with other companies).
- The previous recruiter profile page (`Profile`) still exists and works; Company profile in the dashboard is the recommended place now.
