# Job Hunt frontend starter

A beginner-friendly React + TypeScript + Vite starter for the Job Hunt project. It includes a responsive landing page, sample job search cards, Applicant/Recruiter login UI, Forgot Password UI, Interview Practice Lab, Contact Us, and a separate hidden admin entry point.

> **Important:** This is a frontend starter, not a production-ready authenticated app. The forms currently show setup messages. Supabase authentication, registration, database queries, secure role authorization, and storage policies still need to be implemented and tested.

## Requirements

- Node.js LTS (includes npm)
- VS Code (recommended)
- A Supabase project (optional for the first UI preview)

## Run the project

1. Extract the ZIP file.
2. Open the `job-hunt-frontend` folder in VS Code.
3. Open the VS Code terminal (Terminal → New Terminal).
4. Run:

   ```bash
   npm install
   npm run dev
   ```

5. Open the local URL printed in the terminal, usually `http://localhost:5173`.

## Connect Supabase later

1. Copy `.env.example` to `.env.local`.
2. In Supabase, open Project Settings → API and copy the project URL and publishable key.
3. Put them in `.env.local`:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```

4. Restart the Vite server after changing environment variables.

Only use the Supabase publishable/anon key in browser code. Never put a service-role or secret key in a `VITE_` variable or frontend source. Configure and test Row Level Security policies before connecting real user data.

## Production build

```bash
npm run build
npm run preview
```

Vite outputs the production build into `dist/`. For Vercel, import the GitHub repository and use the default Vite settings (`npm run build`, output directory `dist`). Add the same environment variables in Vercel project settings when Supabase is configured.

## Current pages

- Home and sample job search
- Applicant / Recruiter login UI
- Forgot password UI
- Interview Practice Lab (self-review starter)
- Contact Us form UI
- Admin login entry under Contact Us
- In-app interview notifications (rescheduled / details updated, live via Supabase Realtime) — see [INTERVIEW_NOTIFICATIONS_SETUP.md](INTERVIEW_NOTIFICATIONS_SETUP.md) (migration 009)
- Application pipeline: recruiter Kanban at `/#/recruiter/pipeline`, applicant progress timeline, admin recruitment overview — see [PIPELINE_SETUP.md](PIPELINE_SETUP.md) (migration 008)
- Support messages: admin replies to Contact Us messages, users follow up under My messages — see [SUPPORT_MESSAGES_SETUP.md](SUPPORT_MESSAGES_SETUP.md) (migration 007)
- Interview practice (keyword coverage scoring, no AI) at `/#/applicant/practice` — see [INTERVIEW_PRACTICE_SETUP.md](INTERVIEW_PRACTICE_SETUP.md); run `npm test` for the scoring tests
- Applicant dashboard at `/#/applicant/overview` — see [APPLICANT_SETUP.md](APPLICANT_SETUP.md) for migration 004
- Recruiter dashboard at `/#/recruiter/overview` — see [RECRUITER_SETUP.md](RECRUITER_SETUP.md) for the required SQL migration
- Admin dashboard at `/#/admin/overview` — see [ADMIN_SETUP.md](ADMIN_SETUP.md) for the required SQL migration, first-admin setup and Edge Function

No user data is persisted yet. Do not use this starter to handle real accounts until authentication, authorization, RLS, recovery callbacks, and storage access have been implemented and tested.
