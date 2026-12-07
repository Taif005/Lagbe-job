# Job Lagbe

A job portal for applicants, recruiters and administrators, built with React,
TypeScript, Vite and Supabase. Live at https://lagbe-job.vercel.app.

**Full documentation:** [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md)
(features, database, security, testing, deployment, troubleshooting).

## Quick start

Requires Node.js LTS.

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd install
```

Copy `.env.example` to `.env.local` and fill in your Supabase project URL and
**publishable** key (Supabase → Project Settings → API):

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Never put a service-role or secret key in a `VITE_` variable or in frontend code.

```powershell
npm.cmd run dev
```

Open http://localhost:5173.

| Command | Purpose |
|---|---|
| `npm.cmd run dev` | Local development server |
| `npm.cmd test` | Automated tests |
| `npm.cmd run build` | Type-check and production build (`dist/`) |

Pushing to `main` deploys to Vercel automatically.

## Areas

- Public site: home, job search, interview practice showcase, Contact Us
- Applicant dashboard — `/#/applicant/overview`
- Recruiter dashboard — `/#/recruiter/overview` (including the Pipeline Kanban board)
- Admin dashboard — `/#/admin/overview`

## Database setup

Run the SQL migrations in `supabase/migrations/` (001 → 010) in the Supabase SQL
Editor, then the matching `supabase/verify_*.sql` checks. Feature guides:

- [ADMIN_SETUP.md](ADMIN_SETUP.md) — admin dashboard, first admin, `admin-users` Edge Function (migrations 001, 003)
- [RECRUITER_SETUP.md](RECRUITER_SETUP.md) — recruiter workflow (migration 002)
- [APPLICANT_SETUP.md](APPLICANT_SETUP.md) — applicant dashboard and resumes (migration 004)
- [INTERVIEW_PRACTICE_SETUP.md](INTERVIEW_PRACTICE_SETUP.md) — interview practice and question bank (migrations 005, 006)
- [SUPPORT_MESSAGES_SETUP.md](SUPPORT_MESSAGES_SETUP.md) — support conversations (migration 007)
- [PIPELINE_SETUP.md](PIPELINE_SETUP.md) — application pipeline / Kanban (migration 008)
- [INTERVIEW_NOTIFICATIONS_SETUP.md](INTERVIEW_NOTIFICATIONS_SETUP.md) — in-app interview reschedule notifications (migration 009)
- [PROFILE_PICTURES_SETUP.md](PROFILE_PICTURES_SETUP.md) — profile picture uploads for applicants and recruiters (migration 010)
