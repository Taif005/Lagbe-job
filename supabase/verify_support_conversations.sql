-- =============================================================================
-- Job Lagbe — verify migration 007 (support conversations). Read-only.
-- Every row should say "ok".
-- =============================================================================
select 'contact_messages new columns' as check_name,
       case when count(*) = 4 then 'ok' else 'MISSING (' || count(*) || '/4)' end as result
from information_schema.columns
where table_schema = 'public' and table_name = 'contact_messages'
  and column_name in ('user_id', 'updated_at', 'last_reply_at', 'last_reply_by')
union all
select 'statuses are new/in_progress/replied/resolved',
       case when pg_get_constraintdef(oid) like '%in_progress%' and pg_get_constraintdef(oid) like '%replied%' then 'ok' else 'OLD' end
from pg_constraint where conname = 'contact_messages_status_check' and conrelid = 'public.contact_messages'::regclass
union all
select 'no leftover ''read'' statuses',
       case when count(*) = 0 then 'ok' else count(*) || ' ROWS' end
from public.contact_messages where status = 'read'
union all
select 'replies table with RLS',
       case when bool_and(relrowsecurity) then 'ok' else 'MISSING' end
from pg_class where oid = to_regclass('public.contact_message_replies')
union all
select 'users cannot insert replies directly',
       case when has_table_privilege('authenticated', 'public.contact_message_replies', 'insert') then 'AUTHENTICATED CAN INSERT' else 'ok' end
union all
select 'reply functions',
       case when count(*) = 3 then 'ok' else 'MISSING (' || count(*) || '/3)' end
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('admin_reply_contact_message', 'user_reply_contact_message', 'owns_contact_message')
union all
select 'guard triggers',
       case when count(*) = 2 then 'ok' else 'MISSING (' || count(*) || '/2)' end
from pg_trigger where not tgisinternal and tgname in ('contact_messages_guard_insert', 'contact_messages_guard_update')
union all
select 'ownership + admin policies',
       case when count(*) = 3 then 'ok' else 'MISSING (' || count(*) || '/3)' end
from pg_policies where policyname in ('contact_messages_select_own', 'contact_replies_admin_select', 'contact_replies_owner_select');

-- Review every policy on contact_messages (older broad SELECT policies would
-- still apply because policies are OR-ed):
-- select policyname, cmd, roles, qual from pg_policies where tablename = 'contact_messages';
