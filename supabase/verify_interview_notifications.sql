-- =============================================================================
-- Job Lagbe — verify migration 009 (interview reschedule notifications). Read-only.
-- Every row should say "ok".
-- =============================================================================
select 'message helper exists' as check_name,
       case when to_regprocedure('public.jl_reschedule_message(text,text,timestamptz,timestamptz,text,text,text,text,text,timestamptz,timestamptz,text,text,text,text,text)') is not null then 'ok' else 'MISSING' end as result
union all
select 'recruiter reschedule uses new message',
       case when pg_get_functiondef('public.recruiter_reschedule_interview(uuid,timestamptz,timestamptz,text,text,text,text,text,boolean)'::regprocedure) like '%jl_reschedule_message%' then 'ok' else 'OLD' end
union all
select 'admin reschedule uses new message',
       case when pg_get_functiondef('public.admin_reschedule_interview(uuid,timestamptz,timestamptz,text,text,text,text,text)'::regprocedure) like '%jl_reschedule_message%' then 'ok' else 'OLD' end
union all
select 'notifications in Realtime publication',
       case when exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then 'ok' else 'NOT ADDED' end
union all
select 'users cannot insert notifications directly',
       case when has_table_privilege('authenticated', 'public.notifications', 'insert') then 'AUTHENTICATED CAN INSERT' else 'ok' end
union all
select 'RLS on notifications',
       case when relrowsecurity then 'ok' else 'RLS OFF' end
from pg_class where oid = 'public.notifications'::regclass;

-- Review every policy on notifications (older broad policies would still apply, because policies are OR-ed):
-- select policyname, cmd, roles, qual from pg_policies where tablename = 'notifications';
