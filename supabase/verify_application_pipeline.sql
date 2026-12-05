-- =============================================================================
-- Job Lagbe — verify migration 008 (application pipeline). Read-only.
-- Every row should say "ok".
-- =============================================================================
select 'status list includes offered' as check_name,
       case when pg_get_constraintdef(oid) like '%offered%' then 'ok' else 'MISSING' end as result
from pg_constraint where conname = 'applications_status_check' and conrelid = 'public.applications'::regclass
union all
select 'transition rules function',
       case when public.jl_status_transition_allowed('shortlisted', 'offered')
             and not public.jl_status_transition_allowed('submitted', 'hired') then 'ok' else 'WRONG' end
union all
select 'guard checks transitions',
       case when pg_get_functiondef('public.applications_guard()'::regprocedure) like '%jl_status_transition_allowed%' then 'ok' else 'OLD' end
union all
select 'recruiter status function accepts offered',
       case when pg_get_functiondef('public.recruiter_set_application_status(uuid,text,text)'::regprocedure) like '%offered%' then 'ok' else 'OLD' end
union all
select 'admin status function accepts offered',
       case when pg_get_functiondef('public.admin_set_application_status(uuid,text,text)'::regprocedure) like '%offered%' then 'ok' else 'OLD' end
union all
select 'admin pipeline summary exists',
       case when to_regprocedure('public.admin_application_pipeline_summary(int,int)') is not null then 'ok' else 'MISSING' end
union all
select 'anon cannot call admin summary',
       case when has_function_privilege('anon', 'public.admin_application_pipeline_summary(int,int)', 'execute') then 'ANON CAN CALL' else 'ok' end
union all
select 'RLS still on for applications',
       case when relrowsecurity then 'ok' else 'RLS OFF' end
from pg_class where oid = 'public.applications'::regclass;

-- Existing records are untouched. To see how many applications sit in each stage:
-- select status, count(*) from public.applications group by 1 order by 1;
