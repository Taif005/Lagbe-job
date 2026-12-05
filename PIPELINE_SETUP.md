# Application pipeline (Kanban, progress tracker, recruitment overview)

All three dashboards read the **same `applications` table**. No new application
table was created, and existing records keep their current status.

| Pipeline stage | Database value | Who can set it |
|---|---|---|
| Applied | `submitted` | set automatically when someone applies |
| Screening | `reviewed` | recruiter |
| Shortlisted | `shortlisted` | recruiter |
| Interview | `interview` | only when an interview is scheduled (or one was completed) |
| Offer | `offered` (**new**) | recruiter |
| Hired | `hired` | recruiter |
| Rejected (separate end state) | `rejected` | recruiter |

Administrators can override any stage from an application's detail panel (recorded in the audit log).

**Application status vs interview status:** the application stage is shown above.
An interview has its own status (scheduled / completed / cancelled / no-show) on the Interviews page.
Cancelling an interview does **not** change the application stage.

## Permitted moves (enforced by the database)

| From | Can move to |
|---|---|
| Applied | Screening, Shortlisted, Interview\*, Rejected |
| Screening | Applied, Shortlisted, Interview\*, Rejected |
| Shortlisted | Screening, Interview\*, Offer, Hired, Rejected |
| Interview | Shortlisted, Offer, Hired, Rejected |
| Offer | Shortlisted, Interview\*, Hired, Rejected |
| Hired | Offer, Screening (reopen) |
| Rejected | Screening (reopen) |

\* Moving a card to **Interview** opens the "Schedule interview" form when there is no interview yet.

The rule list lives in `jl_status_transition_allowed()` (SQL) and is mirrored in
`src/lib/pipeline.ts`. `npm.cmd test` fails if the two lists ever differ.

**No emails are sent** when a card moves. The applicant gets an in-app
notification for Screening (first time), Shortlisted, Offer, Hired and Rejected,
the same as the existing status buttons.

## Step 1 — run migration 008

1. Open the Supabase dashboard → your project → **SQL Editor** → **New query**.
2. Open this file in VS Code / Notepad, copy **all** of it, paste it into the editor, and click **Run**:
   `supabase/migrations/20261209_008_application_pipeline.sql`
3. You should see "Success. No rows returned".

To open the file from PowerShell:

```powershell
notepad "E:\Job Hunt\job-hunt-frontend\supabase\migrations\20261209_008_application_pipeline.sql"
```

## Step 2 — check that it worked

In a new SQL Editor query, paste and run `supabase/verify_application_pipeline.sql`.
Every row should say **ok**.

```powershell
notepad "E:\Job Hunt\job-hunt-frontend\supabase\verify_application_pipeline.sql"
```

## Step 3 — test locally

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
npm.cmd run dev
```

Then open http://localhost:5173 and check:

- **Recruiter** → *Pipeline*: choose a job, drag a card to another column (or use "Move to…"). Columns that are not allowed dim while dragging.
- **Applicant** → *My applications*: open an application to see the progress timeline.
- **Admin** → *Applications*: the recruitment overview is at the top. Click a stage or a job to filter the table.

## Step 4 — deploy

The site redeploys on Vercel when `main` is pushed:

```powershell
git add -A
```

```powershell
git commit -m "Add shared application pipeline"
```

```powershell
git push
```

Run migration 008 **before** recruiters use the Offer stage. Until it is run, the
Pipeline page still loads, but moving to Offer fails with a clear error message
and the admin overview shows a "needs the pipeline database update" note.

## Security notes

- Recruiters only see applications for their own jobs (existing RLS policies, unchanged).
- Status changes go through `recruiter_set_application_status`, which checks job ownership and the permitted moves. The `applications_guard` trigger checks the same rules again, even if someone writes to the table directly.
- Applicants can only read their own applications. History shown to them excludes recruiters' private notes.
- `admin_application_pipeline_summary()` returns data only to administrators.
- Resume files stay in the private Storage bucket and open through short-lived signed links, as before.
- RLS is not disabled anywhere, and no service-role key is used in the frontend.
