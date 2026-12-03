-- =============================================================================
-- Job Lagbe — verify interview practice (migration 005 + seed). Read-only.
-- Every row should say "ok".
-- =============================================================================
select 'practice tables exist with RLS on' as check_name,
       case when count(*) = 4 and bool_and(c.relrowsecurity) then 'ok' else 'MISSING (' || count(*) || '/4)' end as result
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('interview_questions', 'interview_practice_sessions', 'interview_practice_answers', 'saved_interview_questions')
union all
select 'practice policies',
       case when count(*) >= 12 then 'ok' else 'MISSING (' || count(*) || ')' end
from pg_policies where schemaname = 'public'
  and tablename in ('interview_questions', 'interview_practice_sessions', 'interview_practice_answers', 'saved_interview_questions')
union all
select 'practice triggers',
       case when count(*) = 4 then 'ok' else 'MISSING (' || count(*) || '/4)' end
from pg_trigger where not tgisinternal and tgname in ('interview_questions_touch', 'interview_sessions_guard', 'interview_answers_before', 'interview_answers_after')
union all
select 'question bank seeded (>= 50 active questions)',
       case when count(*) >= 50 then 'ok (' || count(*) || ')' else 'ONLY ' || count(*) || ' — run supabase/seeds/interview_questions.sql' end
from public.interview_questions where is_active
union all
select 'every question has a model answer and concepts',
       case when count(*) = 0 then 'ok' else count(*) || ' INCOMPLETE' end
from public.interview_questions
where char_length(sample_answer) < 10 or jsonb_array_length(concepts) = 0
union all
select 'anonymous visitors cannot read practice data',
       case when has_table_privilege('anon', 'public.interview_practice_answers', 'select')
              or has_table_privilege('anon', 'public.interview_practice_sessions', 'select')
            then 'ANON HAS ACCESS' else 'ok' end;

-- Questions per category:
-- select category, count(*) from public.interview_questions where is_active group by 1 order by 1;
