-- =============================================================================
-- Job Lagbe — Interview practice (question bank, sessions, answers, bookmarks)
-- File: supabase/migrations/20261206_005_interview_practice.sql
--
-- REQUIRES: 001_admin_dashboard.sql (public.is_admin()). Independent of 002–004.
-- No AI is involved: scores are calculated in the browser by
-- src/lib/interviewScoring.ts (keyword coverage) and stored here.
--
-- Tables (all with RLS):
--   interview_questions         question bank; applicants read ACTIVE rows, admins manage all
--   interview_practice_sessions one row per practice session, owned by the applicant
--   interview_practice_answers  one row per submitted answer, owned by the applicant
--   saved_interview_questions   bookmarks (one per applicant per question)
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → New query → paste → Run.
-- Then run supabase/seeds/interview_questions.sql to load the question bank.
-- Safe to run more than once.
-- =============================================================================

begin;

do $$
begin
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'Run 20261202_001_admin_dashboard.sql first (public.is_admin() is missing).';
  end if;
end $$;

-- Applicant check used by insert policies (SECURITY DEFINER avoids RLS recursion).
create or replace function public.is_active_applicant()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.role = 'employee' and p.is_suspended = false);
$$;
revoke all on function public.is_active_applicant() from public, anon;
grant execute on function public.is_active_applicant() to authenticated;

-- -----------------------------------------------------------------------------
-- 1. Question bank
--    concepts = JSON array of { "id": text, "label": text, "weight": number,
--                               "keywords": [text, ...] }   (keywords = synonyms/phrases)
--    tips     = JSON array of text
-- -----------------------------------------------------------------------------
create table if not exists public.interview_questions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,80}$'),
  category text not null check (char_length(category) between 2 and 60),
  job_role text check (job_role is null or char_length(job_role) <= 80),
  difficulty text not null check (difficulty in ('beginner', 'intermediate', 'advanced')),
  question_type text not null check (question_type in ('hr', 'behavioral', 'technical')),
  question text not null check (char_length(question) between 5 and 500),
  concepts jsonb not null default '[]'::jsonb check (jsonb_typeof(concepts) = 'array' and jsonb_array_length(concepts) between 1 and 15),
  sample_answer text not null check (char_length(sample_answer) between 10 and 4000),
  explanation text check (explanation is null or char_length(explanation) <= 2000),
  tips jsonb not null default '[]'::jsonb check (jsonb_typeof(tips) = 'array'),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists interview_questions_active_category_idx on public.interview_questions (is_active, category, difficulty);

create or replace function public.interview_questions_touch()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists interview_questions_touch on public.interview_questions;
create trigger interview_questions_touch
  before update on public.interview_questions
  for each row execute function public.interview_questions_touch();

alter table public.interview_questions enable row level security;
grant select on public.interview_questions to authenticated;
grant insert, update, delete on public.interview_questions to authenticated; -- still limited by the admin policies below

-- Signed-in users read active questions; admins also see inactive ones.
drop policy if exists "interview_questions_read" on public.interview_questions;
create policy "interview_questions_read" on public.interview_questions
  for select to authenticated using (is_active or public.is_admin());

drop policy if exists "interview_questions_admin_insert" on public.interview_questions;
create policy "interview_questions_admin_insert" on public.interview_questions
  for insert to authenticated with check (public.is_admin());

drop policy if exists "interview_questions_admin_update" on public.interview_questions;
create policy "interview_questions_admin_update" on public.interview_questions
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "interview_questions_admin_delete" on public.interview_questions;
create policy "interview_questions_admin_delete" on public.interview_questions
  for delete to authenticated using (public.is_admin());

-- Admin edits to the question bank are recorded in the audit log.
drop trigger if exists audit_admin_change on public.interview_questions;
create trigger audit_admin_change
  after update or delete on public.interview_questions
  for each row execute function public.audit_admin_change();

-- -----------------------------------------------------------------------------
-- 2. Practice sessions
-- -----------------------------------------------------------------------------
create table if not exists public.interview_practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  category text check (category is null or char_length(category) <= 60),
  difficulty text check (difficulty is null or difficulty in ('beginner', 'intermediate', 'advanced')),
  question_type text check (question_type is null or question_type in ('hr', 'behavioral', 'technical')),
  mode text not null default 'practice' check (mode in ('practice', 'learning')),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'abandoned')),
  question_ids uuid[] not null check (cardinality(question_ids) between 1 and 30),
  current_index integer not null default 0 check (current_index >= 0),
  questions_attempted integer not null default 0,  -- answered + skipped (kept by triggers/app)
  questions_completed integer not null default 0,  -- submitted answers only (trigger)
  questions_skipped integer not null default 0 check (questions_skipped >= 0),
  average_score numeric(5, 2),                     -- average of submitted answers (trigger)
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists interview_sessions_user_idx on public.interview_practice_sessions (user_id, created_at desc);

alter table public.interview_practice_sessions enable row level security;
revoke all on public.interview_practice_sessions from anon;
grant select, insert, delete on public.interview_practice_sessions to authenticated;
-- Applicants may only move through the session; score counters are set by triggers.
revoke update on public.interview_practice_sessions from authenticated;
grant update (current_index, status, questions_skipped, completed_at) on public.interview_practice_sessions to authenticated;

drop policy if exists "interview_sessions_select_own" on public.interview_practice_sessions;
create policy "interview_sessions_select_own" on public.interview_practice_sessions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "interview_sessions_insert_own" on public.interview_practice_sessions;
create policy "interview_sessions_insert_own" on public.interview_practice_sessions
  for insert to authenticated with check (user_id = auth.uid() and public.is_active_applicant());

drop policy if exists "interview_sessions_update_own" on public.interview_practice_sessions;
create policy "interview_sessions_update_own" on public.interview_practice_sessions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "interview_sessions_delete_own" on public.interview_practice_sessions;
create policy "interview_sessions_delete_own" on public.interview_practice_sessions
  for delete to authenticated using (user_id = auth.uid());

create or replace function public.interview_sessions_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- Counters always start at zero, whatever the browser sends.
    new.questions_attempted := 0;
    new.questions_completed := 0;
    new.questions_skipped := 0;
    new.average_score := null;
    new.current_index := 0;
    new.status := 'in_progress';
    new.completed_at := null;
    new.started_at := now();
    return new;
  end if;
  if new.current_index > cardinality(new.question_ids) then
    raise exception 'Invalid question position.' using errcode = '22023';
  end if;
  if new.questions_skipped > cardinality(new.question_ids) then
    raise exception 'Invalid skip count.' using errcode = '22023';
  end if;
  if new.status = 'completed' and old.status <> 'completed' then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  new.questions_attempted := new.questions_completed + new.questions_skipped;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists interview_sessions_guard on public.interview_practice_sessions;
create trigger interview_sessions_guard
  before insert or update on public.interview_practice_sessions
  for each row execute function public.interview_sessions_guard();

-- -----------------------------------------------------------------------------
-- 3. Answers
-- -----------------------------------------------------------------------------
create table if not exists public.interview_practice_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.interview_practice_sessions (id) on delete cascade,
  question_id uuid not null references public.interview_questions (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  answer_text text not null check (char_length(trim(answer_text)) between 1 and 5000),
  score integer not null check (score between 0 and 100),
  matched_concepts jsonb not null default '[]'::jsonb check (jsonb_typeof(matched_concepts) = 'array'),
  missing_concepts jsonb not null default '[]'::jsonb check (jsonb_typeof(missing_concepts) = 'array'),
  details jsonb not null default '{}'::jsonb,
  earned_weight numeric(8, 2) not null default 0,
  total_weight numeric(8, 2) not null default 0,
  attempt_number integer not null default 1,
  submitted_at timestamptz not null default now(),
  unique (session_id, question_id)
);

create index if not exists interview_answers_user_idx on public.interview_practice_answers (user_id, submitted_at desc);
create index if not exists interview_answers_question_idx on public.interview_practice_answers (user_id, question_id);

alter table public.interview_practice_answers enable row level security;
revoke all on public.interview_practice_answers from anon;
grant select, insert on public.interview_practice_answers to authenticated;
-- Answers are immutable once submitted (no update grant). They are removed
-- together with their session.

drop policy if exists "interview_answers_select_own" on public.interview_practice_answers;
create policy "interview_answers_select_own" on public.interview_practice_answers
  for select to authenticated using (user_id = auth.uid());

-- The answer must belong to the caller AND to one of the caller's own
-- in-progress sessions, and the question must be part of that session.
drop policy if exists "interview_answers_insert_own" on public.interview_practice_answers;
create policy "interview_answers_insert_own" on public.interview_practice_answers
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.interview_practice_sessions s
      where s.id = session_id and s.user_id = auth.uid()
        and s.status = 'in_progress' and question_id = any (s.question_ids)
    )
  );

-- Server-side bookkeeping: attempt number per question, and session counters.
create or replace function public.interview_answers_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid();
  new.submitted_at := now();
  select count(*) + 1 into new.attempt_number
  from public.interview_practice_answers a
  where a.user_id = new.user_id and a.question_id = new.question_id;
  return new;
end;
$$;

create or replace function public.interview_answers_after()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.interview_practice_sessions s set
    questions_completed = x.n,
    average_score = x.avg_score
  from (select count(*) as n, round(avg(score)::numeric, 2) as avg_score
        from public.interview_practice_answers where session_id = new.session_id) x
  where s.id = new.session_id;
  return null;
end;
$$;

revoke all on function public.interview_answers_before() from public, anon, authenticated;
revoke all on function public.interview_answers_after() from public, anon, authenticated;

drop trigger if exists interview_answers_before on public.interview_practice_answers;
create trigger interview_answers_before
  before insert on public.interview_practice_answers
  for each row execute function public.interview_answers_before();

drop trigger if exists interview_answers_after on public.interview_practice_answers;
create trigger interview_answers_after
  after insert on public.interview_practice_answers
  for each row execute function public.interview_answers_after();

-- -----------------------------------------------------------------------------
-- 4. Bookmarks
-- -----------------------------------------------------------------------------
create table if not exists public.saved_interview_questions (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  question_id uuid not null references public.interview_questions (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

alter table public.saved_interview_questions enable row level security;
revoke all on public.saved_interview_questions from anon;
grant select, insert, delete on public.saved_interview_questions to authenticated;

drop policy if exists "saved_interview_questions_select_own" on public.saved_interview_questions;
create policy "saved_interview_questions_select_own" on public.saved_interview_questions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "saved_interview_questions_insert_own" on public.saved_interview_questions;
create policy "saved_interview_questions_insert_own" on public.saved_interview_questions
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "saved_interview_questions_delete_own" on public.saved_interview_questions;
create policy "saved_interview_questions_delete_own" on public.saved_interview_questions
  for delete to authenticated using (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 5. Summary statistics for the signed-in user (SECURITY INVOKER: RLS applies)
--    sessions_total     every session started
--    sessions_completed sessions finished with "Finish" (status completed)
--    answers            submitted answers (skips are NOT answers); every attempt counts
--    distinct_questions different questions answered at least once
--    average_score      mean score over all submitted answers
--    best_score         highest single answer score
-- -----------------------------------------------------------------------------
create or replace function public.interview_practice_stats()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'sessions_total',     (select count(*) from public.interview_practice_sessions where user_id = auth.uid()),
    'sessions_completed', (select count(*) from public.interview_practice_sessions where user_id = auth.uid() and status = 'completed'),
    'answers',            (select count(*) from public.interview_practice_answers where user_id = auth.uid()),
    'distinct_questions', (select count(distinct question_id) from public.interview_practice_answers where user_id = auth.uid()),
    'average_score',      (select round(avg(score)::numeric, 1) from public.interview_practice_answers where user_id = auth.uid()),
    'best_score',         (select max(score) from public.interview_practice_answers where user_id = auth.uid())
  );
$$;
revoke all on function public.interview_practice_stats() from public, anon;
grant execute on function public.interview_practice_stats() to authenticated;

commit;

notify pgrst, 'reload schema';
