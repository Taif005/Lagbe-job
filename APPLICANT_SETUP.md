# Job Lagbe — Applicant Dashboard Setup

Applicants now get a full dashboard at `https://lagbe-job.vercel.app/#/applicant/overview`. They land there after
signing in. Clicking **Apply now** on the public home page also opens the dashboard on that job, so they can choose a resume.

> **One manual step:** run migration **004** in Supabase (Step 1). Without it, the dashboard still works, but:
> - Applying uses a simpler fallback, and duplicate applications aren't blocked by the database.
> - Company logos and descriptions don't show.
> - Resume renaming, the overview totals and the per-application history are unavailable.

---

## What applicants can do

| Section | Features |
|---|---|
| **Overview** | Welcome, job search box, real totals (applications, awaiting review, shortlisted, upcoming interviews, hired, saved jobs, resumes), recent applications, upcoming interviews, recent notifications, **profile completion checklist** (calculated from real profile data), **recommended jobs**. |
| **Browse jobs** | Only **active** jobs whose deadline hasn't passed. Search by title/company/keyword, location, minimum salary, date posted; sort by newest, deadline or salary; "hide jobs I applied to"; pagination. All filtering happens in the database. |
| **Job details** | Full description, salary, deadline, location, company info and logo (from the recruiter's company profile), Apply, Save, and your status if you already applied. |
| **Apply** | Checks sign-in, applicant role, that the job is open, deadline, and duplicates. Pick which resume to send, upload one on the spot, or apply without. A confirmation shows job, company, date, resume and status, with a **Track application** link. If you already applied, it shows your existing application instead. |
| **My applications** | Search by job/company, filter by status and date, sort, paginate. Each application shows the resume that was sent, the status with a plain-English explanation, interviews, and recorded updates. |
| **Saved jobs** | Stored in the database (they're still there after signing out and back in). Shows when a saved job is closed or expired, or if you already applied. Apply directly. |
| **My resumes** | Upload a PDF (max 10 MB), view, download, rename, delete. The newest resume is the default for new applications. A resume already sent with an application is locked, so the recruiter always sees exactly what you submitted. |
| **Interviews** | Upcoming / Past / Cancelled. Time is shown in your timezone (plus the recruiter's), with the meeting link or location and instructions. **Add to Google Calendar** or download an **.ics** file. Read-only. |
| **Notifications** | Application submitted, shortlisted / status changes, interview scheduled / rescheduled / cancelled. Unread count, mark as read, "View" buttons that jump to the right page. |
| **My profile** | Name, phone, location, headline, skills, education, experience, photo URL, with validation and a live completion meter. Your role can never be changed here. |
| **Account settings** | Change password (Supabase Auth), sign out, preferences, privacy summary, **request account deletion** (sent to the admin inbox; nothing is deleted automatically). |
| **Help & support** | FAQ, plus a contact form that saves to the existing `contact_messages` inbox (admins see it in the admin dashboard). |

### Status names (the same database values everywhere)

| Database value | Applicant sees | Recruiter / admin sees |
|---|---|---|
| `submitted` | Submitted | New |
| `reviewed` | Under review | Reviewed |
| `shortlisted` | Shortlisted | Shortlisted |
| `interview` | Interview stage | Interview |
| `hired` | Hired | Hired |
| `rejected` | Not selected | Rejected |

These values come from migration 002. No new statuses were added. Applicants can't change a status: the database refuses it.

### Recommendations
These use simple, transparent keyword matching. Words from the applicant's **skills** and **headline** are compared with job
titles and descriptions; a title match counts more, and a location match adds a little. Jobs already applied to are left out.
Each card says which words matched. **No AI is used.**

---

## Step 1 — Run migration 004 (required)

1. Supabase Dashboard → your project → **SQL Editor** → **New query**.
2. Paste the whole of `supabase/migrations/20261205_004_applicant_workflow.sql` and click **Run**.
3. Run `supabase/verify_applicant_setup.sql`. Every row should say `ok`.
   - If the unique-index row isn't `ok`, some applicant applied twice to the same job before this change. Run the commented
     query at the bottom of the verify file to find them, delete the extra rows in the Table Editor, then re-run the migration.

It needs migrations 001 and 002 (already applied). It does **not** need 003, but you should apply 003 too (see ADMIN_SETUP.md).

### What migration 004 changes and why

| Change | Why |
|---|---|
| Unique index on `applications (job_id, employee_id)` | Duplicate applications are impossible at the database level, not just hidden in the UI. |
| `applications_guard` (updated) | New applications are also refused when the deadline has passed or the resume belongs to someone else. |
| `applicant_apply()` | The Apply button calls this. It checks the account, job, deadline, existing application and resume ownership, then saves the application and an "application submitted" notification **together**. A double-click or two tabs can't create two applications. |
| Trigger `resumes_keep_attached` + two **restrictive** Storage policies | A resume (database row **and** PDF file) attached to any application can't be deleted or overwritten by anyone using the app, so recruiters can always open what was submitted. Unused resumes can still be deleted. |
| `resumes.display_name` + `applicant_rename_resume()` | Friendly labels such as "Frontend CV". Applicants can only rename their own resumes. |
| `get_company_profiles()` | Job pages show the company name, logo, website, description and location, **without** exposing recruiters' phone numbers or other private fields. |
| `applicant_dashboard_stats()` | Overview totals for the signed-in applicant only. |
| `applicant_application_history()` | Status/interview history of your **own** application, without the recruiter's private notes. |

---

## Run, build and deploy (PowerShell)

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

No new packages and no new environment variables. Commit and push to `main`; Vercel deploys automatically:

```powershell
git add -A
```

```powershell
git commit -m "Add applicant dashboard"
```

```powershell
git push origin main
```

---

## Testing checklist

Use two applicant accounts (A and B) and one recruiter.

**Access**
- [ ] Logged out → `/#/applicant/jobs` shows the login page with a message.
- [ ] Recruiter or admin → `/#/applicant/overview` shows **Access denied**.
- [ ] Logged out → home page **Apply now** asks you to sign in.

**Profile**
- [ ] A edits headline, skills, education and experience, saves, refreshes the page: the changes are kept and the completion % rises.
- [ ] Invalid phone or photo URL is rejected. Role can't be changed (a direct API attempt returns "Only administrators can change account roles…").

**Jobs, saving and applying**
- [ ] Browse shows only active, unexpired jobs. Search, location, salary and date filters change the results.
- [ ] Save a job, sign out, sign back in: it's still on Saved jobs. Unsave works.
- [ ] Apply with a selected resume: the confirmation shows the right job, resume and "Submitted". The recruiter gets a "New application" notification, and A gets "Application submitted".
- [ ] Apply again to the same job: you see "You already applied" (no second row in `applications`).
- [ ] Upload a new resume afterwards: the earlier application still shows the **original** resume.
- [ ] An old application with no resume says "No resume was attached to this application".
- [ ] A job past its deadline or closed: no Apply button, and the database refuses a direct attempt.

**Status, interviews, notifications**
- [ ] Recruiter shortlists A: A sees "Shortlisted" with the explanation and a notification, and the Overview count updates.
- [ ] Recruiter schedules an interview: it appears under Interviews (your timezone), with the link/location, the calendar buttons and a notification.
- [ ] Reschedule or cancel: A sees the new time or the cancellation, plus a notification.
- [ ] B never sees A's applications, interviews or notifications.

**Resumes**
- [ ] Upload PDF ≤ 10 MB works; a non-PDF or larger file is rejected before uploading.
- [ ] View / Download open the file; the link expires after ~60 seconds.
- [ ] A resume sent with an application shows a lock badge and can't be deleted. Deleting the last unused resume returns to the "Upload your first resume" state.

**Regression**
- [ ] Recruiter and admin dashboards still load and work.
- [ ] On a phone-width screen: menu, job cards and dialogs work without sideways scrolling.

---

## Limitations / manual configuration

- **Run migration 004 manually** (and 003 if you haven't). Nothing was changed in your Supabase project by this code.
- **No profile-photo upload:** there's no public Storage bucket for photos, so applicants paste an image URL. To add uploads later, create a
  public `avatars` bucket with an insert/update policy limited to the user's own folder (`(storage.foldername(name))[1] = auth.uid()::text`).
- **No email/SMS.** Notifications are in-app only, and the app never claims otherwise.
- **Interview confirmation** (applicant accepts/declines) isn't implemented; it needs a new column and policy. Applicants see recruiter-set details only.
- **Account deletion** is a request to the admins, not instant. Admins can delete accounts with no history via the `admin-users` Edge Function;
  accounts with applications should be suspended instead, to keep recruiters' records accurate.
- **No category or remote/on-site filters:** job posts don't record those fields.
- **Upload progress:** the Supabase client doesn't report upload percentage, so a spinner is shown instead.
- The old **Profile** page (`/profile`) still works for applicants, but **My profile** in the dashboard is the recommended place now.
