-- =============================================================================
-- Job Lagbe — verify migration 004 (read-only). Every row should say "ok".
-- =============================================================================
select 'one application per job (unique index)' as check_name,
       case when count(*) = 1 then 'ok' else 'MISSING — check for duplicate applications' end as result
from pg_indexes where schemaname = 'public' and indexname = 'applications_one_per_job_employee'
union all
select 'applicant functions',
       case when count(*) = 5 then 'ok' else 'MISSING (' || count(*) || '/5)' end
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'applicant_apply', 'applicant_rename_resume', 'applicant_dashboard_stats',
  'applicant_application_history', 'get_company_profiles')
union all
select 'resume retention trigger',
       case when count(*) = 1 then 'ok' else 'MISSING' end
from pg_trigger where tgname = 'resumes_keep_attached' and not tgisinternal
union all
select 'resume file protection policies (restrictive)',
       case when count(*) = 2 then 'ok' else 'MISSING (' || count(*) || '/2)' end
from pg_policies where schemaname = 'storage' and tablename = 'objects'
  and policyname in ('resumes_keep_attached_files_delete', 'resumes_keep_attached_files_update')
  and permissive = 'RESTRICTIVE'
union all
select 'resumes.display_name column',
       case when count(*) = 1 then 'ok' else 'MISSING' end
from information_schema.columns where table_schema = 'public' and table_name = 'resumes' and column_name = 'display_name'
union all
select 'applicant_apply not callable anonymously',
       case when has_function_privilege('anon', 'public.applicant_apply(uuid, uuid)', 'execute') then 'ANON CAN EXECUTE' else 'ok' end
union all
select 'resumes bucket is private',
       case when bool_and(not public) then 'ok' else 'BUCKET IS PUBLIC — make it private' end
from storage.buckets where id = 'resumes';

-- Any duplicate applications that would block the unique index:
-- select job_id, employee_id, count(*) from public.applications group by 1, 2 having count(*) > 1;
