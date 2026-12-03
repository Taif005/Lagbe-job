# Job Lagbe — Interview Practice Setup

Applicants get an **Interview practice** section in their dashboard (`/#/applicant/practice`, under "Prepare").
It uses a predefined question bank and a **Keyword Coverage Score**. **No AI, no API key and no paid service is used.**

---

## What's included

**For applicants**
- **Overview:**
  - Sessions, questions answered, average coverage and best score (all real data).
  - A chart of recent scores.
  - Recent sessions, categories with progress, recently practised questions and bookmarks.
  - A "Resume" banner for an unfinished session.
  - Empty states for new users.
- **Start practicing:** choose category, job role, difficulty, type (HR / behavioral / technical), "not answered yet / answered before /
  bookmarked", number of questions, and mode:
  - **Practice mode:** the model answer and key ideas stay hidden until you submit.
  - **Learning mode:** you can open the model answer and key ideas before answering.
- **Session:**
  - "Question X of Y" with a progress bar, and a text box (max 5,000 characters) whose draft is saved on the device.
  - Submit, Skip, Bookmark, Save & exit (resume later), Finish now.
  - After submitting, you see: the score, ideas covered and ideas to add, your own answer, the model answer, why it works, and tips.
- **Summary:** answered and skipped counts, the average (submitted answers only), per-question results, and "Practise again".
- **Question bank:** search and filters, a "Study" view (learning) and "Practise" (a one-question session).
- **History:** every session (date, category, difficulty, answered/skipped, average, status), average and best score per day, and
  a session detail panel with every answer and its feedback. You can delete a session (with confirmation).

**For admins:** **Admin dashboard → Question bank**
- Create, edit, activate/deactivate and delete questions (concepts are edited as JSON, with validation).
- A built-in **"Test the keywords"** box: paste any answer and see its score instantly.
- Changes are recorded in the audit log.

**Public site:** the existing Interview Practice Lab page now links to the full feature.

---

## How the score works (`src/lib/interviewScoring.ts`)

Each question has 3–6 **concepts**. Each concept has a label, a **weight** (importance) and **keywords** (the main term plus
synonyms and alternative phrases).

```
score = round( sum(weights of concepts found in the answer) / sum(weights of all concepts) × 100 )
```

- The text is lower-cased, accents are removed, punctuation becomes spaces, and repeated spaces collapse (so "Node.js", "node-js" and "NODE JS" all match).
- Only **whole words and phrases** match: `state` does not match "statement"; `sql` does not match "mysql".
- Simple plurals on the last word are accepted ("component" ↔ "components").
- Each concept counts **once**, however often it is repeated. **Length never earns points.**
- Empty answers score 0. Missing or invalid weights count as 1. If there are no concepts, the score is 0. The same input always gives the same result.
- In the UI it is always called a **Keyword Coverage Score**, with a note that it does not judge meaning, accuracy or delivery.
- The function sits behind an `AnswerEvaluator` interface, so a different evaluator (e.g. AI) could be added later without changing the UI or database.

**Statistics definitions:**
- **Questions answered** = submitted answers (every attempt counts; skips never count).
- **Average** and **best** use submitted answers only.
- A session's average uses that session's submitted answers.
- "Practise again" creates a new attempt; earlier attempts are kept.

---

## Step 1 — Run migration 005

Supabase Dashboard → **SQL Editor** → **New query** → paste `supabase/migrations/20261206_005_interview_practice.sql` → **Run**.
It needs migration 001 (already applied). Safe to run more than once.

### Tables and security (what each policy does)

| Table | Who can do what (Row Level Security) |
|---|---|
| `interview_questions` | Signed-in users read **active** questions. **Admins** (`is_admin()`) read all, and are the only ones who can insert, update or delete. Admin edits are audit-logged. `slug` is a stable unique id. |
| `interview_practice_sessions` | Each applicant reads, creates and deletes **only their own** sessions (`user_id = auth.uid()`). Only active applicant accounts can create them. Through the API, applicants can update **only** `current_index`, `status`, `questions_skipped` and `completed_at` (column grants); answered counts and averages are set by the database. |
| `interview_practice_answers` | Each applicant reads and inserts **only their own** answers. An insert is accepted only if the session belongs to the caller, is still in progress, and contains that question. `user_id`, the attempt number and the time are set by the database, not the browser. Answers can't be edited (no update permission); they're removed only with their session. One answer per question per session. |
| `saved_interview_questions` | Each applicant reads, adds and removes **only their own** bookmarks. The primary key `(user_id, question_id)` prevents duplicates. |

**Recruiters can't see anyone's practice history:** no policy grants it. Anonymous visitors can't read any practice table.
`interview_practice_stats()` runs with the caller's own permissions, so it only ever counts the caller's rows.

> **Honest limitation:** the score is calculated in the browser and then stored. RLS stops anyone touching *another* user's data,
> but a technically skilled user could submit a fake score for **themselves**. That only affects their own practice statistics. Recruiters
> never see these scores, so nothing is decided based on them.

## Step 2 — Load the question bank (54 questions)

SQL Editor → New query → paste `supabase/seeds/interview_questions.sql` → **Run**.

- **54 original questions** across 10 categories (HR & behavioral 7, General 5, Communication & problem-solving 5,
  JavaScript & TypeScript 6, React & frontend 6, Backend & APIs 5, SQL & databases 5, Python & data analysis 5,
  Marketing/sales/customer service 5, Fresh graduate 5).
- Each one has a model answer, weighted concepts with synonyms, an explanation and tips. Every model answer was checked to score 100%,
  and a generic "I am hardworking and motivated" answer averages 2%.
- **Safe to re-run:** it uses `ON CONFLICT (slug) DO NOTHING`, so existing questions, admin edits, deactivated questions and all practice history are untouched.

## Step 3 — Verify

Run `supabase/verify_interview_practice.sql`. Every row should say `ok`.

---

## Run, test, build (PowerShell)

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd install
```

Run the scoring unit tests (18 tests; uses Node's built-in test runner, **no extra packages**; needs Node 22.18+ or 23.6+, and you have Node 26):

```powershell
npm.cmd test
```

```powershell
npm.cmd run dev
```

```powershell
npm.cmd run build
```

## Deploy

```powershell
git add -A
```

```powershell
git commit -m "Add interview practice with keyword coverage scoring"
```

```powershell
git push origin main
```

Vercel deploys automatically. No new environment variables are needed.

---

## Testing checklist

**Access and security**
- [ ] Logged out → `/#/applicant/practice` shows the login page. Recruiter/admin → Access denied.
- [ ] Applicant A cannot see applicant B's sessions, answers or bookmarks (each sees only their own History).
- [ ] An admin can add, edit and deactivate questions; a deactivated question disappears from applicants' question bank.

**Practice flow**
- [ ] Start → choose React, 3 questions, Practice mode → no model answer or keywords before submitting.
- [ ] Submit a partial answer → score, covered and missing ideas, model answer, explanation and tips appear.
- [ ] Type a draft, refresh the page → the draft is still there. Save & exit → "Resume" banner → resumes at the same question.
- [ ] Skip a question → the summary shows it as skipped, and "Questions answered" doesn't increase.
- [ ] Learning mode → "Show model answer & key ideas" works before answering.
- [ ] Bookmark a question → it appears under Bookmarked questions and in the "Bookmarked" filters.
- [ ] Summary → "Practise again" starts a one-question session; History shows attempt #2.
- [ ] History → open a session → every answer and its feedback; delete it → the statistics update.

**Scoring sanity:** in Admin → Question bank → edit a question, use "Test the keywords".
- [ ] The model answer scores 100%.
- [ ] Repeating one keyword many times doesn't raise the score.
- [ ] A word containing a keyword (e.g. "statement" for "state") doesn't match.

**Regression:** jobs, applications, resumes, interviews, the recruiter dashboard and the admin dashboard still work.

---

## What I verified and what still needs your Supabase project

- **Done locally:**
  - `npm.cmd run build` passes and `npm.cmd test` passes (18/18).
  - All 54 seed model answers score 100%.
  - The full practice flow was clicked through in the browser against a temporary local mock of the API (start, answer, score, skip, summary, overview, history, question bank, mobile layout).
- **Needs you:** run migration 005 and the seed (Steps 1–2). Until then the page shows "Database setup required". Nothing in your
  Supabase project was changed by this code. Migration 003 (admin operations) is also still waiting to be applied.

---

## Landing page section (public)

The home page's Interview Practice section (`#interview-practice`; the **Interview Practice** link in the top menu scrolls to it) is
built by `src/components/PracticeShowcase.tsx`.

- **Category cards** come from the real question bank through `public_interview_categories()` (migration 006). It returns only category
  names and counts, with no questions, answers, keywords or user data. Until 006 is applied, the cards show the standard category list
  with "Sign in to see questions", plus a note saying live counts aren't available.
- **Start practicing / a category card / Explore questions** open the dashboard's Interview Practice. A signed-out visitor is sent to
  the normal sign-in page (with a practice-specific message). The chosen category or view is remembered in this browser tab
  (`src/lib/practiceIntent.ts`), so after signing in the start dialog opens with that category selected, or the Question bank tab opens.
- **Public demo:** "What is React, and why is it used?" is scored by the **same** `scoreAnswer()` function. It uses an explicitly public demo
  question (`src/lib/practiceDemo.ts`), so the protected question bank is never exposed. Demo answers aren't saved or sent anywhere. Before a
  visitor tries, a clearly labelled example result is shown, calculated live from a sample partial answer.
- The old standalone practice page (4 hardcoded questions) was removed; any old link to it now scrolls to this section.

### Step 4 — Run migration 006 (for live category counts)

SQL Editor → paste `supabase/migrations/20261207_006_public_practice_categories.sql` → **Run**.
To check it, run `select * from public.public_interview_categories();`. It should list your categories with counts.
