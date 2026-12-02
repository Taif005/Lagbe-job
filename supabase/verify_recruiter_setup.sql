-- =============================================================================
-- Job Lagbe — verify the recruiter workflow migration (read-only)
-- Supabase Dashboard → SQL Editor → paste → Run. Every row should say "ok".
-- =============================================================================
select 'application status constraint' as check_name,
       case when pg_get_constraintdef(c.oid) like '%shortlisted%' and pg_get_constraintdef(c.oid) like '%interview%'
            then 'ok' else 'MISSING' end as result
from pg_constraint c
where c.conrelid = 'public.applications'::regclass and c.conname = 'applications_status_check'
union all
select 'interview columns',
       case when count(*) = 6 then 'ok' else 'MISSING (' || count(*) || '/6)' end
from information_schema.columns
where table_schema = 'public' and table_name = 'interviews'
  and column_name in ('ends_at', 'interview_mode', 'meeting_url', 'location', 'notes', 'timezone')
union all
select 'application_events table (RLS on)',
       case when bool_and(c.relrowsecurity) then 'ok' else 'MISSING' end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'application_events'
union all
select 'recruiter functions',
       case when count(*) = 12 then 'ok' else 'MISSING (' || count(*) || '/12)' end
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'is_active_recruiter', 'recruiter_owns_application', 'recruiter_can_view_applicant',
  'recruiter_can_view_resume', 'recruiter_can_view_resume_object', 'applicant_owns_application',
  'recruiter_set_application_status', 'recruiter_schedule_interview', 'recruiter_reschedule_interview',
  'recruiter_set_interview_status', 'recruiter_delete_job', 'recruiter_dashboard_stats')
union all
select 'guard triggers (jobs, applications)',
       case when count(*) = 2 then 'ok' else 'MISSING (' || count(*) || '/2)' end
from pg_trigger where tgname in ('jobs_guard', 'applications_guard') and not tgisinternal
union all
select 'recruiter + notification policies',
       case when count(*) = 9 then 'ok' else 'MISSING (' || count(*) || '/9)' end
from pg_policies where policyname in (
  'recruiter_view_applicant_profiles', 'recruiter_view_job_applications', 'applicant_view_own_applications',
  'recruiter_view_attached_resumes', 'recruiter_read_attached_resume_files', 'interviews_participants_select',
  'notifications_select_own', 'notifications_mark_read_own', 'application_events_recruiter_select')
union all
select 'resumes bucket is still private',
       case when bool_and(not public) then 'ok' else 'BUCKET IS PUBLIC — make it private' end
from storage.buckets where id = 'resumes';

-- -----------------------------------------------------------------------------
-- Review ALL policies on the tables the recruiter dashboard uses. Older
-- policies you created before may be broader than the new ones (policies are
-- OR-ed together). In particular, check that no older policy lets recruiters
-- read every resume or every storage object in the 'resumes' bucket.
-- -----------------------------------------------------------------------------
select schemaname, tablename, policyname, cmd, roles, qual
from pg_policies
where (schemaname = 'public' and tablename in ('profiles', 'jobs', 'applications', 'resumes', 'interviews', 'notifications', 'application_events'))
   or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;
