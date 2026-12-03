-- =============================================================================
-- Job Lagbe — verify migration 003 (read-only). Every row should say "ok".
-- =============================================================================
select 'admin operation functions' as check_name,
       case when count(*) = 5 then 'ok' else 'MISSING (' || count(*) || '/5)' end as result
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'admin_set_application_status', 'admin_reschedule_interview', 'admin_set_interview_status',
  'admin_role_series', 'admin_interview_summary')
union all
select 'functions not callable by anonymous visitors',
       case when bool_or(has_function_privilege('anon', p.oid, 'execute')) then 'ANON CAN EXECUTE — re-run the migration' else 'ok' end
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and (p.proname like 'admin\_%' or p.proname like 'recruiter\_%')
union all
select 'platform_settings row exists (RLS on)',
       case when exists (select 1 from public.platform_settings where id = 1)
             and (select relrowsecurity from pg_class where oid = 'public.platform_settings'::regclass)
            then 'ok' else 'MISSING' end
union all
select 'platform_settings policies',
       case when count(*) = 2 then 'ok' else 'MISSING (' || count(*) || '/2)' end
from pg_policies where tablename = 'platform_settings'
  and policyname in ('platform_settings_public_read', 'platform_settings_admin_update')
union all
select 'visitors can read public settings fields only',
       case when has_column_privilege('anon', 'public.platform_settings', 'support_email', 'select')
             and not has_column_privilege('anon', 'public.platform_settings', 'updated_by', 'select')
             and not has_table_privilege('anon', 'public.platform_settings', 'update')
            then 'ok' else 'CHECK GRANTS' end
union all
select 'admin_dashboard_stats returns interview counts',
       case when pg_get_functiondef('public.admin_dashboard_stats()'::regprocedure) like '%interviews_upcoming%'
            then 'ok' else 'OLD VERSION' end;
