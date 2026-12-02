# Job Lagbe — Admin Dashboard Setup

This guide explains, step by step, how to switch on the admin dashboard. Do the steps **in order**.

> **Why is setup needed?** The dashboard code is in the app, but the database must be told that admins
> are allowed to see everyone's data. That permission lives in Supabase (Row Level Security), not in the
> website. Until you run the SQL below, the dashboard shows a "Database setup required" message.

---

## What you get

| Section | What it does | Notes |
|---|---|---|
| Overview | Live totals (incl. upcoming interviews), 30-day charts, recent users/jobs/applications/interviews/messages | One database call for all totals |
| Users | Search, filter by role/status/date, sort, paginate, view, edit, change role, suspend/restore, delete | Delete only for accounts with no jobs/applications/resumes |
| Jobs | Search, filter by status/recruiter/date, view, edit, publish, close, reopen, move to draft, delete | Delete is blocked when a job has applications — close it instead |
| Recruiters | Company info, jobs posted, active jobs, applications received | |
| Applicants | Career profile, application count, resume count | |
| Applications | Filter by status, job, applicant, recruiter, resume, date. Detail panel with resume, interviews and full **history**; admin **status override** (reason required) | Overrides notify the applicant and are audit-logged |
| Resumes | Metadata + secure 60-second signed links | Bucket stays private |
| Reports | Registrations, applicant vs recruiter growth, jobs, applications, interviews; group by day/week/month; status breakdowns; top jobs; top recruiters | Exact database counts (UTC days) |
| Messages | Inbox with new/read/resolved, search, reply by email, delete | Opening a message marks it read |
| Interviews | Upcoming / past / all, search, type filter; reschedule, cancel (reason required), mark completed / no-show | Applicant notified in-app; audit-logged |
| Audit logs | Every admin action: role/suspension changes, job edits/deletes, application overrides, interview changes, message deletes, settings changes. Filter by area, admin, date | Written by the database; read-only |
| Settings | **Public site settings** (support email/phone/address on Contact Us, announcement banner), rows per page, sidebar, **system checks** | Every setting changes the live site |
| My profile | Edit name/phone/location/photo, send password-reset email | |

The admin area lives at `https://lagbe-job.vercel.app/#/admin/overview`. Signing in with the Admin button
(Contact Us page) takes you there automatically.

---

## Step 1 — Run the database migration (required)

1. Open <https://supabase.com/dashboard> and choose your Job Lagbe project.
2. In the left menu click **SQL Editor** → **New query**.
3. Open the file `supabase/migrations/20261202_001_admin_dashboard.sql` from this project in VS Code,
   select everything (Ctrl+A), copy (Ctrl+C) and paste it into the SQL Editor.
4. Click **Run**. You should see "Success. No rows returned".

It is safe to run more than once. It does **not** delete or rewrite any existing data.

### What the migration changes (in plain English)

| Change | Why |
|---|---|
| `profiles.is_suspended`, `suspended_at`, `suspended_reason` | Lets admins suspend accounts |
| `is_admin()` function | The one trusted check "is the signed-in user an active admin?" used by every admin rule |
| Trigger `profiles_guard_privileged_fields` | **Security fix:** stops anyone from making themselves admin (sign-up metadata, profile upsert or direct API call). Only an existing admin, the SQL Editor, or server code with the service-role key can change roles or suspension. Admins cannot change their own role. |
| `contact_messages.status`, `read_at`, `resolved_at` | New / read / resolved inbox. Existing messages start as `new`. Visitors cannot set these fields. |
| `admin_audit_log` table + triggers | Records admin edits to profiles and jobs, job deletions, message deletions, and (via the Edge Function) Auth suspensions/deletions. Admins can read it; nobody can edit it from the browser. |
| Extra RLS policies named `admin_…` | Let admins read profiles, jobs, applications, resumes, saved jobs and messages, and update profiles, jobs and messages. Your existing applicant/recruiter policies are untouched. **No admin delete policy on jobs** — deletion goes through the safe function below. |
| Storage policy `admin_read_resume_files` | Admins can create short-lived signed links for files in the private `resumes` bucket. The bucket stays private. |
| Functions `admin_dashboard_stats`, `admin_activity_series`, `admin_report_summary`, `admin_top_jobs`, `admin_top_recruiters`, `admin_application_statuses`, `admin_get_user_emails` | Counting and charts are done inside the database, so the browser never downloads whole tables. Each one refuses non-admins. |
| Function `admin_delete_job` | Deletes a job only if it has **zero applications**. It removes that job's saved-job bookmarks first and returns how many. |
| Indexes | Faster admin filtering and sorting |

> If the Storage policy part fails with a permission error, create it in **Storage → Policies →
> resumes → New policy** instead: operation **SELECT**, target role **authenticated**, policy definition
> `bucket_id = 'resumes' and public.is_admin()`.

## Step 1b — Run the admin operations migration (003)

Migrations **001** (admin) and **002** (recruiter workflow) are already applied on your project. Migration 003 adds:

| Change | Why |
|---|---|
| `admin_set_application_status`, `admin_reschedule_interview`, `admin_set_interview_status` | Admin overrides. Each checks `is_admin()`, then saves the change, the application history entry, the applicant notification and an **audit-log row** together (all or nothing). |
| `admin_dashboard_stats()` updated | Adds upcoming / next-7-days / total interview counts. |
| `admin_role_series`, `admin_interview_summary` | Applicant vs recruiter growth and interview reports, counted in the database. |
| `platform_settings` table (one row) | Support email/phone/address shown on Contact Us and an optional announcement banner. Anyone can read it (it is public site text); only admins can update it; who changed it is stamped by the database and every change is audit-logged. |

Run it the same way: SQL Editor → New query → paste `supabase/migrations/20261204_003_admin_operations.sql` → **Run**.
Then run `supabase/verify_admin_operations.sql` — every row should say `ok`. In the dashboard, **Settings → System checks**
should show all three migrations green.

## Step 2 — Verify the migration

1. SQL Editor → **New query**.
2. Paste `supabase/verify_admin_setup.sql` and click **Run**.
3. Every row should say `ok`. The last row says `NO ADMIN YET` until you finish Step 3.

## Step 3 — Make your first administrator

1. On the website, register a normal account (applicant is fine) with the email you want to use as admin.
   Verify the email and sign in once.
2. Open `supabase/grant_first_admin.sql`, replace **all three** `YOUR_ADMIN_EMAIL@example.com` with your email.
3. Paste it into the SQL Editor and click **Run**. The final result row should show `role = admin`.
4. On the website go to **Contact Us → Admin**, sign in with that account. You land on the admin overview.

To add more admins later, use **Users → open a user → Role → Admin** (you must type `MAKE ADMIN` to confirm).

## Step 4 — Deploy the Edge Function (recommended)

Without this function the dashboard still works, but:
- **Suspend** only sets a flag on the profile. The website refuses suspended users at login, but someone
  calling the Supabase API directly could still sign in.
- **Delete account** is disabled.

The function `supabase/functions/admin-users/index.ts` runs on Supabase's servers with the service-role key
(which never reaches the browser). It re-checks that the caller is an admin on every request.

In **Windows PowerShell**, inside the project folder:

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npx supabase login
```

```powershell
npx supabase functions deploy admin-users --project-ref YOUR_PROJECT_REF
```

`YOUR_PROJECT_REF` is the part of your Supabase URL before `.supabase.co`
(Project Settings → General → Reference ID). You do **not** need to set any secrets — Supabase provides
`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions automatically.

Check it: Admin dashboard → **Settings → System checks** → "admin-users Edge Function" should be green.

### How deletion handles data
The function refuses to delete accounts that have any jobs, applications or resumes (suspend those
instead, so history is preserved). For other accounts it deletes the user's saved-job bookmarks and
notifications, writes an audit entry, then deletes the Auth user (and profile).

---

## Run and build locally (PowerShell)

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd install
```

```powershell
npm.cmd run dev
```

Open the printed address (usually <http://localhost:5173>). To open the admin area directly use
<http://localhost:5173/#/admin/overview>.

```powershell
npm.cmd run build
```

No new npm packages were added. Charts are drawn with plain HTML/CSS.

---

## Deploy (GitHub → Vercel)

Vercel redeploys automatically when `main` changes.

```powershell
git add -A
```

```powershell
git commit -m "Add admin dashboard"
```

```powershell
git push origin main
```

- No new Vercel environment variables are needed (`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are unchanged).
- **Never** add the service-role key to Vercel or to any `VITE_` variable.
- Run the SQL (Steps 1–3) before or right after deploying; until then the admin area shows a setup message,
  and applicant/recruiter features keep working as before.

---

## Testing checklist

**Logged out**
- [ ] Visiting `/#/admin/users` shows the Administrator login with "Please sign in with an administrator account."
- [ ] Home, job list, contact form still work. Submitting the contact form still succeeds.

**Applicant account**
- [ ] Sign in through the normal login → applicant dashboard (unchanged).
- [ ] Visiting `/#/admin/overview` shows **Access denied**.
- [ ] Profile save still works; applying to a job, saving jobs and uploading/viewing a resume still work.
- [ ] (Optional, advanced security test) An API request made with the applicant's own access token,
      `PATCH /rest/v1/profiles?id=eq.<their id>` with body `{"role":"admin"}`, must fail with
      "Only administrators can change account roles or suspension status." (Running the same UPDATE in the
      SQL Editor succeeds on purpose — the SQL Editor is trusted.)

**Recruiter account**
- [ ] Recruiter dashboard, posting/editing/deleting own jobs and viewing applicants' resumes unchanged.
- [ ] `/#/admin/overview` shows **Access denied**.

**Admin account**
- [ ] Overview numbers match what you see in Supabase Table Editor.
- [ ] Users: search, role filter, date filter, sort, pagination; open a user; edit a field; save.
- [ ] Change a test user's role → confirm → role badge updates → entry appears in Settings → Audit log.
- [ ] Your own account shows "You cannot change your own role…".
- [ ] Suspend a test user → that user can no longer sign in → Restore → they can sign in again.
- [ ] Jobs: close an active job → it disappears from the public home page → reopen it → it returns.
- [ ] Try deleting a job that has applications → button disabled with explanation.
- [ ] Resumes: "View" opens the PDF in a new tab; the link stops working after ~60 seconds.
- [ ] Messages: open a new message → becomes Read; Mark resolved; Mark unread; Delete (with confirmation).
- [ ] Reports: change the range presets and custom dates; totals update.
- [ ] Settings → System checks are all green (Edge Function amber until deployed).
- [ ] Phone-width screen: menu button opens the sidebar; tables don't overflow the page.

---

## Known limitations / manual configuration

- **Applying the SQL and deploying the Edge Function are manual steps** (nothing was changed in your
  Supabase project by this code change).
- I could not read your live RLS policies (that needs the secret key). The new admin policies are added
  alongside yours, so existing behaviour is preserved, but review them in **Authentication → Policies**.
- Application statuses are owned by recruiters; the admin override exists for corrections and always requires a reason.
  have no status workflow yet, so inventing one was avoided. The Applications filter lists only statuses that
  actually exist in your data.
- Email search is not supported (emails live in Supabase Auth, not `profiles`). Emails are shown for the
  rows on screen via the admin-only `admin_get_user_emails` function.
- Reports use UTC days. Charts group by week when the range is longer than 45 days.
- Recruiter verification/approval does not exist in the schema and was not invented. If you want it, add a
  `verified_at` column plus an admin-only policy, similar to the suspension columns.
- Admins can reschedule/cancel interviews but not create them (recruiters schedule interviews for their own jobs).
- Preferences (rows per page, collapsed sidebar) are stored in the browser, not the database.
