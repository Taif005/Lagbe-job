-- =============================================================================
-- Job Lagbe — verify the admin migration (read-only; safe to run any time)
-- Supabase Dashboard → SQL Editor → paste → Run. Every row should say "ok".
-- =============================================================================
select 'profiles suspension columns' as check_name,
       case when count(*) = 3 then 'ok' else 'MISSING' end as result
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
  and column_name in ('is_suspended', 'suspended_at', 'suspended_reason')
union all
select 'contact_messages status columns',
       case when count(*) = 3 then 'ok' else 'MISSING' end
from information_schema.columns
where table_schema = 'public' and table_name = 'contact_messages'
  and column_name in ('status', 'read_at', 'resolved_at')
union all
select 'admin_audit_log table (RLS on)',
       case when bool_and(c.relrowsecurity) then 'ok' else 'MISSING' end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'admin_audit_log'
union all
select 'admin functions',
       case when count(*) = 9 then 'ok' else 'MISSING (' || count(*) || '/9)' end
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'is_admin', 'admin_dashboard_stats', 'admin_activity_series', 'admin_report_summary',
  'admin_top_jobs', 'admin_top_recruiters', 'admin_application_statuses',
  'admin_get_user_emails', 'admin_delete_job')
union all
select 'privilege guard trigger',
       case when count(*) = 1 then 'ok' else 'MISSING' end
from pg_trigger where tgname = 'profiles_guard_privileged_fields' and not tgisinternal
union all
select 'admin RLS policies',
       case when count(*) >= 11 then 'ok' else 'MISSING (' || count(*) || ')' end
from pg_policies where policyname like 'admin\_%'
union all
select 'RLS still enabled on core tables',
       case when bool_and(c.relrowsecurity) then 'ok' else 'RLS DISABLED SOMEWHERE' end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('profiles', 'jobs', 'applications', 'resumes', 'saved_jobs', 'contact_messages')
union all
select 'at least one admin exists',
       case when count(*) > 0 then 'ok' else 'NO ADMIN YET (see grant_first_admin.sql)' end
from public.profiles where role = 'admin';

-- Optional: list every policy on the tables the dashboard uses.
-- select tablename, policyname, cmd, roles, qual
-- from pg_policies
-- where schemaname in ('public', 'storage')
-- order by tablename, policyname;
