-- =============================================================================
-- Job Lagbe — Public interview-practice category summary
-- File: supabase/migrations/20261207_006_public_practice_categories.sql
--
-- REQUIRES: 20261206_005_interview_practice.sql
--
-- WHY: the landing page shows the real question-bank categories to signed-out
-- visitors. interview_questions is (correctly) readable only by signed-in
-- users, so this adds ONE read-only function that returns category names and
-- question counts for ACTIVE questions — no question text, model answers,
-- keywords, or any user data. No tables or policies are changed.
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
-- =============================================================================

create or replace function public.public_interview_categories()
returns table (category text, total bigint, beginner bigint, intermediate bigint, advanced bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select q.category::text,
         count(*),
         count(*) filter (where q.difficulty = 'beginner'),
         count(*) filter (where q.difficulty = 'intermediate'),
         count(*) filter (where q.difficulty = 'advanced')
  from public.interview_questions q
  where q.is_active
  group by q.category
  order by q.category;
$$;

revoke all on function public.public_interview_categories() from public;
grant execute on function public.public_interview_categories() to anon, authenticated;

notify pgrst, 'reload schema';

-- Verify (should list your categories with counts):
-- select * from public.public_interview_categories();
