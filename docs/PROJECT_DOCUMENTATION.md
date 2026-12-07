# Job Lagbe — Project Documentation

**Live site:** https://lagbe-job.vercel.app
**Repository branch:** `main` (every push deploys automatically on Vercel)
**Last updated:** December 2026

This document explains what Job Lagbe does, how it is built, how its security
works, and how to run, test, change and deploy it. Feature-specific setup
guides are listed in [section 13](#13-setup-guides-and-scripts).

---

## Contents

1. [What Job Lagbe is](#1-what-job-lagbe-is)
2. [Technology](#2-technology)
3. [Running the project](#3-running-the-project)
4. [Project structure](#4-project-structure)
5. [User roles and sign-in](#5-user-roles-and-sign-in)
6. [Public website](#6-public-website)
7. [Applicant dashboard](#7-applicant-dashboard)
8. [Recruiter dashboard](#8-recruiter-dashboard)
9. [Admin dashboard](#9-admin-dashboard)
10. [Shared features](#10-shared-features)
11. [Database](#11-database)
12. [Security model](#12-security-model)
13. [Setup guides and scripts](#13-setup-guides-and-scripts)
14. [Testing](#14-testing)
15. [Deployment](#15-deployment)
16. [Making changes safely](#16-making-changes-safely)
17. [Known limitations and optional extras](#17-known-limitations-and-optional-extras)
18. [Troubleshooting](#18-troubleshooting)

---

## 1. What Job Lagbe is

Job Lagbe is a job portal with three kinds of users:

| Role | What they do |
|---|---|
| **Applicant** (job seeker) | Browses jobs, applies with a resume, tracks applications, attends interviews, practises interview questions |
| **Recruiter** | Posts jobs, screens applicants on a Kanban board, schedules interviews, makes decisions |
| **Administrator** | Oversees users, jobs, applications, interviews, support messages, site settings and the audit log |

All three dashboards work on the **same data** in one Supabase database, so a
change made in one place (for example a recruiter moving an applicant to
"Shortlisted") shows up everywhere (the applicant's progress tracker, the
admin overview).

## 2. Technology

| Part | Tool |
|---|---|
| User interface | React 19 + TypeScript (strict mode) |
| Build tool / dev server | Vite 6 |
| Icons | lucide-react |
| Backend, database, sign-in, file storage, live updates | Supabase (PostgreSQL, Auth, Storage, Realtime) |
| Hosting | Vercel (deploys from GitHub `main`) |
| Tests | Node's built-in test runner (`node --test`) — no extra packages |

There is no separate backend server. Business rules that must be trusted
(status changes, interview scheduling, notifications, statistics) run **inside
the database** as SQL functions, protected by Row Level Security (RLS).

Routing uses the URL hash, so no router library is needed:

| URL | Opens |
|---|---|
| `/` | Public website |
| `/#/applicant/<section>` | Applicant dashboard |
| `/#/recruiter/<section>` | Recruiter dashboard |
| `/#/admin/<section>` | Admin dashboard |

The three dashboards are loaded only when needed (lazy-loaded), which keeps the
public site fast.

## 3. Running the project

You need **Node.js LTS** and the project folder `E:\Job Hunt\job-hunt-frontend`.

### First time

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd install
```

Create `.env.local` (copy `.env.example`) with your Supabase details from
Supabase → Project Settings → API:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Only the **publishable (anon) key** belongs here. Never put a service-role or
secret key in a `VITE_` variable — anything starting with `VITE_` is shipped to
every visitor's browser.

### Everyday commands

| Command | What it does |
|---|---|
| `npm.cmd run dev` | Starts the local site at http://localhost:5173 (reloads as you edit) |
| `npm.cmd test` | Runs the automated tests |
| `npm.cmd run build` | Type-checks everything and builds the production site into `dist/` |
| `npm.cmd run preview` | Serves the production build locally |

Restart `npm.cmd run dev` after changing `.env.local`.

## 4. Project structure

```
job-hunt-frontend/
├─ index.html, vite.config.ts, tsconfig*.json, package.json
├─ .env.example                 template for .env.local (never commit .env.local)
├─ src/
│  ├─ main.tsx                  entry point
│  ├─ App.tsx                   public site, sign-in/register/recovery, routing
│  ├─ styles.css                public site styles
│  ├─ components/               PasswordInput (show/hide), PracticeShowcase
│  ├─ lib/                      framework-free logic (easy to test)
│  │   ├─ supabase.ts           the Supabase client
│  │   ├─ pipeline.ts           application stages + permitted moves
│  │   ├─ interviewScoring.ts   keyword-coverage scorer for practice answers
│  │   └─ practice*.ts          practice categories, demo, sign-in intent
│  ├─ dashboard/                shared dashboard kit used by all three dashboards
│  │   ├─ ui.tsx                panels, tables, badges, drawers, modals, charts
│  │   ├─ hooks.ts, lib.ts      data loading, formatting, preferences
│  │   ├─ Feedback.tsx          toasts + confirmation dialogs
│  │   ├─ status.tsx            status labels/badges, timezone helpers
│  │   ├─ support*.tsx          support conversation components
│  │   └─ dashboard.css         dashboard styles (classes start with adm-)
│  ├─ applicant/                applicant dashboard (+ practice/ sub-folder)
│  ├─ recruiter/                recruiter dashboard
│  └─ admin/                    admin dashboard
├─ supabase/
│  ├─ migrations/               SQL migrations 001–010 (run in order)
│  ├─ verify_*.sql              read-only checks: every row should say "ok"
│  ├─ seeds/                    interview question bank seed
│  ├─ grant_first_admin.sql     make your first administrator
│  └─ functions/                optional Edge Functions (see section 17)
├─ tests/                       automated tests
└─ *_SETUP.md, docs/            setup guides and this document
```

Each dashboard follows the same pattern:

- `XxxApp.tsx` — the shell: sidebar, header, access check, which page is open
- `context.ts` — shared helpers for that dashboard (toast, confirm, navigate, refresh)
- `pages/` — one file per sidebar section
- detail drawers (e.g. `ApplicationDetail.tsx`) that open on top of any page

## 5. User roles and sign-in

Accounts are Supabase Auth users. Each has a row in `profiles` with a `role`:

| `profiles.role` | Dashboard |
|---|---|
| `employee` | Applicant |
| `recruiter` | Recruiter |
| `admin` | Admin |

- **Register** (applicant or recruiter): email verification is required on the first sign-in.
- **Sign in**: one shared form for all roles. It shows a show/hide password eye button.
- **Forgot password**: sends a Supabase recovery email.
- **Admin sign-in**: reached from the "Admin" button on the Contact Us page. Nobody can make themselves an admin; the first admin is created with `supabase/grant_first_admin.sql`.
- **Suspended accounts** cannot use any dashboard.

Every dashboard re-checks the signed-in user and their role with Supabase when
it opens, and again before sensitive actions. The database enforces the same
rules, so changing the browser code cannot grant extra access.

## 6. Public website

`src/App.tsx`

- **Home**: hero with job search, highlights, and an **Interview Practice** showcase with a short demo.
- **Interview Practice** link: scrolls to the showcase; starting a practice session asks the visitor to sign in as an applicant, then opens practice directly.
- **Contact Us**: a validated message form. Messages are stored in `contact_messages`; signed-in users can follow the conversation later in their dashboard. Support email/phone/address come from the admin's site settings.
- **Announcement banner**: shown when an admin turns it on in Settings.

## 7. Applicant dashboard

`src/applicant/` — URL `/#/applicant/<section>`

| Section | What it does |
|---|---|
| Overview | Totals (applications, in screening, shortlisted, interviews, hired), recent applications, profile completeness checklist, recommended jobs |
| Browse jobs | Search and filter active jobs; save jobs; apply |
| My applications | All applications with status badge and a mini progress bar; click for details |
| Saved jobs | Bookmarked jobs |
| My resumes | Upload (PDF, up to 10 MB), rename, view, delete resumes; resumes attached to an application are kept |
| Interviews | Upcoming and past interviews with time (in your timezone), mode, link or location |
| Notifications | In-app updates with unread count; mark one or all as read; updates live |
| Interview practice | Practice sessions with instant keyword-based feedback (see section 10) |
| My profile | Profile picture upload (JPG/PNG/WebP, up to 5 MB), name, headline, location, phone, skills, experience, education |
| Account settings | Change password, preferences |
| My messages | Support conversations started from Contact Us |
| Help & support | Guidance and contact options |

**Applying** (`ApplyDialog.tsx`): choose or upload a resume, then submit. The
database allows one application per job, only for active jobs before their
deadline, and always starts it at "Applied".

**Application detail**: status explanation in plain words, the **progress
timeline** (Applied → Screening → Shortlisted → Interview → Offer → Hired, with
"Not selected" as a separate end state), latest update, resume sent, interviews
and full update history (recruiters' private notes are never shown).

## 8. Recruiter dashboard

`src/recruiter/` — URL `/#/recruiter/<section>`

| Section | What it does |
|---|---|
| Overview | Job and application totals, latest applicants, job performance table, quick actions |
| My jobs | List, edit, close, reopen or delete jobs (jobs with applications can only be closed, to keep history) |
| Post a job | Create or edit a job with validation; save as draft or publish |
| **Pipeline** | Kanban board / list of applicants by stage (see below) |
| Applicants | Searchable table of everyone who applied, with filters and quick shortlist |
| Shortlisted | Shortlisted candidates and those at interview stage |
| Interviews | Schedule, reschedule, cancel, mark completed / no-show; overlap warning |
| Notifications | New applications and other updates |
| Company profile | Personal profile picture upload, company name, logo link and description shown on job posts |
| Support messages | Conversations with the Job Lagbe team |
| Settings | Account preferences |

### Pipeline (Kanban)

- Columns: Applied, Screening, Shortlisted, Interview, Offer, Hired, and a separate Rejected column, each with a count.
- Choose one job or all jobs; search by name; filter by stage; switch between **Board** and **List**.
- Move an applicant by **dragging the card** or with the **"Move to…"** dropdown (keyboard friendly). Columns you cannot move to are dimmed while dragging.
- Offer, Hired and Rejected ask for confirmation (with an optional private note).
- Moving to **Interview** opens the Schedule interview form when no interview exists yet.
- Moves show instantly and are rolled back with an error message if the database refuses them.
- Moving a card never sends email; the applicant gets an in-app notification for key steps.

### Application detail (recruiter)

Applicant profile, resume (view/download through a short-lived secure link),
interviews, history and private notes, and decision buttons: Move to
screening, Shortlist, Schedule interview, Make offer, Hire, Reject, Reopen.

## 9. Admin dashboard

`src/admin/` — URL `/#/admin/<section>`

| Section | What it does |
|---|---|
| Overview | Platform totals and activity charts |
| Users / Recruiters / Applicants | Search accounts, view details, suspend / restore (suspension and deletion need the `admin-users` Edge Function) |
| Jobs | All jobs, with details and safe deletion |
| Applications | **Recruitment overview** (counts by stage, applications by job, recent stage changes — click to filter) and the full applications table; status override with audit entry |
| Resumes | All uploaded resumes with secure viewing |
| Interviews | All interviews; reschedule / cancel / mark outcome |
| Question bank | Manage interview practice questions, keywords and model answers |
| Messages | Contact Us inbox: status (new / in progress / replied / resolved) and replies |
| Reports | Summaries, top jobs and top recruiters |
| Audit logs | Every admin action, with before/after values |
| Settings | Support contact details and site announcement |
| My profile | Admin's own profile |

Admins can override any application stage (recorded in the audit log). The
Interview stage still requires a real interview.

## 10. Shared features

### Application pipeline (stages)

One set of stages is used everywhere. Database values never change; only the
labels are friendly:

| Stage | Database value |
|---|---|
| Applied | `submitted` |
| Screening | `reviewed` |
| Shortlisted | `shortlisted` |
| Interview | `interview` (requires a scheduled or completed interview) |
| Offer | `offered` |
| Hired | `hired` |
| Rejected | `rejected` |

Permitted moves for recruiters:

| From | To |
|---|---|
| Applied | Screening, Shortlisted, Interview, Rejected |
| Screening | Applied, Shortlisted, Interview, Rejected |
| Shortlisted | Screening, Interview, Offer, Hired, Rejected |
| Interview | Shortlisted, Offer, Hired, Rejected |
| Offer | Shortlisted, Interview, Hired, Rejected |
| Hired | Offer, Screening |
| Rejected | Screening |

The rules live in the SQL function `jl_status_transition_allowed()` and are
mirrored in `src/lib/pipeline.ts`. A test fails if the two ever differ.

> **Application status vs interview status.** An application has a stage
> (above). An interview has its own status: scheduled, completed, cancelled or
> no-show. Cancelling an interview does not change the application stage.

### Interviews

- Scheduled by the recruiter (or admin) with date, start/end time, timezone, online link or in-person location, and instructions.
- Validation: must be in the future, end after start, at most 8 hours, valid link or location; overlapping interviews for the same recruiter need confirmation.
- One active (scheduled) interview per application.

### In-app notifications

Stored in the `notifications` table and shown in each dashboard's
Notifications section with an unread count. Created only by database
functions, never by the browser. Examples:

| Event | Applicant receives |
|---|---|
| Application submitted | Confirmation |
| Stage change | Screening (first time), Shortlisted, Offer, Hired or Not selected |
| Interview scheduled | Time and link/location |
| Interview time changed | "Interview Rescheduled: … moved from <old> to <new> …" |
| Only link/location/instructions changed | "Interview Details Updated: … still on <time> …" |
| Interview cancelled | Time and reason |
| Support reply | Link to the conversation |

Saving an interview with nothing changed creates no notification. Applicants
with the site open see new notifications immediately (Supabase Realtime);
otherwise they appear on the next visit. Recruiters are notified of new
applications.

### Interview practice (no AI)

- 50+ seeded questions across HR, behavioural and technical categories, beginner to advanced, each with a model answer and weighted keyword concepts.
- Applicants answer in their own words; `src/lib/interviewScoring.ts` scores how many key concepts the answer covers, shows which were covered or missed, and shows the model answer.
- Sessions and answers are saved; history and averages are shown. Applicants can save questions.
- Admins manage the bank in **Question bank**.

### Support conversations

Contact Us messages become conversations. Admins reply from Messages; signed-in
users read and answer replies under My messages / Support messages. Guests'
messages are stored but they can only be answered by email (see section 17).

### Platform settings

Admins edit the support email, phone, office address and an optional
announcement banner. Everyone can read them; only admins can change them.

## 11. Database

### Main tables

| Table | Holds |
|---|---|
| `profiles` | One row per user: role, name, company details, applicant details, suspended flag |
| `jobs` | Job posts: title, company, description, location, salary, deadline, status (`draft` / `active` / `closed`), recruiter |
| `applications` | One per applicant per job: stage, applied date, attached resume |
| `application_events` | History of each application: submitted, stage changes, interview events, notes |
| `resumes` | Resume metadata; files live in the private `resumes` Storage bucket |
| `saved_jobs` | Applicants' bookmarks |
| `interviews` | Interview time, mode, link/location, notes, timezone, status |
| `notifications` | In-app notifications (user, type, message, created, read) |
| `contact_messages`, `contact_message_replies` | Support conversations |
| `interview_questions`, `interview_practice_sessions`, `interview_practice_answers`, `saved_interview_questions` | Interview practice |
| `platform_settings` | Site contact details and announcement |
| `admin_audit_log` | Every admin action |

### Migrations

Run in order in Supabase → SQL Editor. Each is safe to run more than once and
never deletes existing data.

| # | File | Adds |
|---|---|---|
| 001 | `20261202_001_admin_dashboard.sql` | Admin role checks, admin read policies, suspension, admin statistics |
| 002 | `20261203_002_recruiter_workflow.sql` | Application statuses, interviews, history, notifications, recruiter functions and guards |
| 003 | `20261204_003_admin_operations.sql` | Admin status/interview actions, audit log, reports, platform settings |
| 004 | `20261205_004_applicant_workflow.sql` | One application per job, safe apply, resume retention, applicant statistics/history |
| 005 | `20261206_005_interview_practice.sql` | Interview practice tables and functions |
| 006 | `20261207_006_public_practice_categories.sql` | Practice categories for the public showcase |
| 007 | `20261208_007_support_conversations.sql` | Support conversations and replies |
| 008 | `20261209_008_application_pipeline.sql` | Offer stage, permitted moves, pipeline summary for admins |
| 009 | `20261210_009_interview_reschedule_notifications.sql` | Rescheduled / details-updated notifications, no-change detection, Realtime for notifications |
| 010 | `20261211_010_profile_pictures.sql` | Public `profile-pictures` bucket (5 MB, JPG/PNG/WebP) with own-folder upload policies |

The question bank is filled by `supabase/seeds/interview_questions.sql`
(safe to re-run; it updates questions instead of duplicating them).

After running a migration, run the matching `supabase/verify_*.sql`; every row
should say **ok**.

### Important database functions

| Function | Used by | Purpose |
|---|---|---|
| `is_admin()`, `is_active_recruiter()`, `is_active_applicant()` | RLS policies | Role checks based on the signed-in user |
| `applicant_apply` | Applicant | Safe apply (active job, deadline, own resume) |
| `recruiter_set_application_status` | Recruiter | Stage change with ownership and permitted-move checks + notification |
| `recruiter_schedule_interview`, `recruiter_reschedule_interview`, `recruiter_set_interview_status` | Recruiter | Interview actions + history + notifications |
| `admin_set_application_status`, `admin_reschedule_interview`, `admin_set_interview_status` | Admin | Overrides, audited |
| `recruiter_dashboard_stats`, `applicant_dashboard_stats`, `admin_dashboard_stats`, `admin_application_pipeline_summary` | Dashboards | Real totals for the signed-in user's own data |
| `applicant_application_history` | Applicant | History without private notes |
| `admin_reply_contact_message`, `user_reply_contact_message` | Support | Conversation replies |

## 12. Security model

These rules are enforced by the **database**, not just the user interface:

- **Row Level Security is on** for every table holding user data. Nothing disables it.
- **The browser only has the publishable key.** The service-role key is used only inside Supabase Edge Functions and is never in frontend code or `VITE_` variables.
- **No trust in the browser**: user IDs and roles always come from the signed-in Supabase session (`auth.uid()`), never from values the page sends.
- **Applicants** see only their own profile, applications, resumes, interviews and notifications.
- **Recruiters** see only applications to their own jobs, and only the profiles and resumes of people who applied to them. They can change only their own jobs and applications.
- **Admins** are checked with `is_admin()` on every admin function; their changes are written to the audit log.
- **Guard triggers** block forbidden direct writes (for example changing who an application belongs to, skipping pipeline stages, or making yourself an admin).
- **Notifications** cannot be created from the browser; users can only mark their own as read.
- **Profile pictures** are in the public `profile-pictures` bucket; users can only write to their own folder (anyone with a picture's link can view it).
- **Resumes** are in a private Storage bucket and are opened through short-lived signed links, only by the owner, the recruiter they applied to, or an admin.
- **No fabricated data**: every number on every dashboard comes from real database rows.

## 13. Setup guides and scripts

| Guide | Covers |
|---|---|
| [ADMIN_SETUP.md](../ADMIN_SETUP.md) | Migration 001/003, first admin, `admin-users` Edge Function |
| [RECRUITER_SETUP.md](../RECRUITER_SETUP.md) | Migration 002 and recruiter testing |
| [APPLICANT_SETUP.md](../APPLICANT_SETUP.md) | Migration 004, resume storage |
| [INTERVIEW_PRACTICE_SETUP.md](../INTERVIEW_PRACTICE_SETUP.md) | Migrations 005/006 and the question bank seed |
| [SUPPORT_MESSAGES_SETUP.md](../SUPPORT_MESSAGES_SETUP.md) | Migration 007 |
| [PIPELINE_SETUP.md](../PIPELINE_SETUP.md) | Migration 008 and the Kanban board |
| [INTERVIEW_NOTIFICATIONS_SETUP.md](../INTERVIEW_NOTIFICATIONS_SETUP.md) | Migration 009 and two-account testing |
| [PROFILE_PICTURES_SETUP.md](../PROFILE_PICTURES_SETUP.md) | Migration 010 and profile picture testing |

Scripts in `supabase/`:

| File | Use |
|---|---|
| `grant_first_admin.sql` | Turn an existing account into the first administrator |
| `verify_admin_setup.sql`, `verify_admin_operations.sql`, `verify_recruiter_setup.sql`, `verify_applicant_setup.sql`, `verify_interview_practice.sql`, `verify_support_conversations.sql`, `verify_application_pipeline.sql`, `verify_interview_notifications.sql`, `verify_profile_pictures.sql` | Read-only checks after each migration |

## 14. Testing

### Automated tests

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd test
```

| Test file | Checks |
|---|---|
| `tests/interviewScoring.test.ts` | Practice answer scoring (keywords, phrases, weights) |
| `tests/profilePicture.test.ts` | Picture type/size/signature checks and safe Storage paths |
| `tests/pipeline.test.ts` | Permitted moves, progress timeline, and that the frontend rules match the SQL migration |

`npm.cmd run build` also type-checks the whole project and fails on any type error.

### Manual check (two accounts)

Use two browsers (or a normal and a private window):

1. Recruiter: post a job.
2. Applicant: apply with a resume → recruiter sees a notification.
3. Recruiter: Pipeline → move the card to Screening, then Shortlisted → applicant's timeline updates.
4. Recruiter: drag to Interview → schedule → applicant sees the interview and a notification.
5. Recruiter: reschedule → applicant gets "Interview Rescheduled" with old and new times.
6. Recruiter: Make offer → Hire → applicant's timeline shows Hired.
7. Admin: Applications → recruitment overview shows the counts and recent changes.

## 15. Deployment

The site is hosted on Vercel and deploys automatically when `main` is pushed to GitHub.

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd test
```

```powershell
npm.cmd run build
```

```powershell
git add -A
```

```powershell
git commit -m "Describe your change"
```

```powershell
git push
```

The new version is live about a minute later. Vercel needs the same two
environment variables as `.env.local` (Vercel → Project → Settings →
Environment Variables).

**Order matters:** if a change needs a new migration, run it in Supabase
**before or right after** deploying, then run its verify script.

## 16. Making changes safely

- **Add a dashboard section:** add the id to the section type in `types.ts`, an entry in the `NAV` list and a `case` in the page switch in `XxxApp.tsx`, and a page file in `pages/`.
- **Change data rules:** write a new numbered migration (`supabase/migrations/2026MMDD_0NN_name.sql`). Never edit a migration that has already been run; never disable RLS; use `security definer` functions with `set search_path = ''` and check `auth.uid()` / role inside them.
- **Change pipeline stages:** update `jl_status_transition_allowed()` in a new migration **and** `src/lib/pipeline.ts`; `npm.cmd test` will tell you if they disagree.
- **Reuse the dashboard kit** (`src/dashboard/`) for tables, badges, drawers, toasts and confirmations so all dashboards look and behave the same.
- **Never** put secret keys in the frontend, hardcode fake data, or claim that an email was sent without a working email integration.
- Before deploying: `npm.cmd test` and `npm.cmd run build` must both pass.

## 17. Known limitations and optional extras

- **Email is not set up.** All notifications are in-app. Supabase still sends its own sign-up confirmation and password recovery emails (rate-limited on the free sender; add custom SMTP in Supabase → Authentication → Emails for real traffic). Guests who use Contact Us without an account can only be answered by email outside the site.
- **Edge Functions are written but not deployed:**
  - `admin-users` — needed for the admin's suspend/restore/delete account buttons. Deploy with the Supabase CLI as described in ADMIN_SETUP.md.
  - `support-reply-email` — optional; would email support replies through Resend. Needs a Resend account and API key.
- **Pipeline board** loads the 500 most recent applications when "All my jobs" is selected; choose a job to see all of its applicants.
- **Interview practice** scores keyword coverage, not meaning — it is a self-review aid, not an AI judge.

## 18. Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| "Could not find the table/function … in the schema cache" | A migration has not been run. Run it in the SQL Editor, then its verify script. |
| A dashboard says "Access denied" | The account's `profiles.role` is not the right one, or the account is suspended. |
| Admin suspend/delete buttons fail | The `admin-users` Edge Function is not deployed. |
| Notifications do not appear live | Check `verify_interview_notifications.sql` → "notifications in Realtime publication". They still appear after refreshing. |
| Build fails | Read the first TypeScript error; fix it and run `npm.cmd run build` again. |
| Changes to `.env.local` ignored | Restart `npm.cmd run dev`. |
| Live site not updated after `git push` | Check the deployment in the Vercel dashboard; wait about a minute and hard-refresh (Ctrl+F5). |
