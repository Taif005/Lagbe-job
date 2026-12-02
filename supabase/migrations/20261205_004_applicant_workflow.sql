-- =============================================================================
-- Job Lagbe — Applicant workflow
-- File: supabase/migrations/20261205_004_applicant_workflow.sql
--
-- REQUIRES: 001 (admin) and 002 (recruiter workflow). Independent of 003.
--
-- WHAT THIS DOES (additive; nothing is deleted):
--   1. One application per applicant per job, enforced by a UNIQUE index
--      (skipped with a notice if duplicates already exist).
--   2. applications_guard also rejects expired jobs (deadline passed) and a
--      resume that does not belong to the applicant.
--   3. applicant_apply(): the safe "Apply" operation — checks role, job,
--      deadline, duplicates and resume ownership, inserts the application and
--      an "application submitted" notification in ONE transaction.
--   4. Resume retention: a resume attached to any application cannot be
--      deleted (database row AND storage file), so recruiters can always open
--      the exact resume that was submitted.
--   5. resumes.display_name + applicant_rename_resume() for friendly labels.
--   6. get_company_profiles(): public company name/logo/website/description
--      for recruiters (no phone or other private fields).
--   7. applicant_dashboard_stats() and applicant_application_history()
--      (history without recruiters' private notes).
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
-- =============================================================================

begin;

do $$
begin
  if to_regprocedure('public.is_admin()') is null or to_regclass('public.application_events') is null then
    raise exception 'Run 20261202_001_admin_dashboard.sql and 20261203_002_recruiter_workflow.sql first.';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. One application per applicant per job
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from public.applications group by job_id, employee_id having count(*) > 1) then
    raise notice 'Skipped unique index: duplicate applications already exist. Remove duplicates, then re-run.';
  else
    create unique index if not exists applications_one_per_job_employee
      on public.applications (job_id, employee_id);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Stricter application guard (replaces the 002 version; same trigger)
-- -----------------------------------------------------------------------------
create or replace function public.applications_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_trusted boolean := session_user in ('postgres', 'supabase_admin') or current_user = 'service_role';
  v_job record;
begin
  if v_trusted or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.employee_id is distinct from auth.uid() then
      raise exception 'You can only apply as yourself.' using errcode = '42501';
    end if;
    select status, deadline into v_job from public.jobs where id = new.job_id;
    if not found or v_job.status <> 'active' then
      raise exception 'This job is not accepting applications.' using errcode = '42501';
    end if;
    if v_job.deadline is not null and v_job.deadline::date < (now() at time zone 'utc')::date then
      raise exception 'The application deadline for this job has passed.' using errcode = '42501';
    end if;
    if new.resume_id is not null and not exists (
      select 1 from public.resumes r where r.id = new.resume_id and r.employee_id = new.employee_id) then
      raise exception 'You can only attach your own resume.' using errcode = '42501';
    end if;
    new.status := 'submitted';
    return new;
  end if;

  if new.job_id is distinct from old.job_id
     or new.employee_id is distinct from old.employee_id
     or new.resume_id is distinct from old.resume_id
     or new.applied_at is distinct from old.applied_at then
    raise exception 'Application details cannot be changed after submission.' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and not public.recruiter_owns_application(old.id) then
    raise exception 'Only the recruiter who owns this job can change the application status.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Notification type: allow 'application_submitted'
--    (only touches the CHECK constraint if one exists; keeps values in use)
-- -----------------------------------------------------------------------------
do $$
declare
  v_con record;
  v_found boolean := false;
  v_values text[] := array['new_application', 'application_status', 'application_submitted',
                           'interview_scheduled', 'interview_rescheduled', 'interview_cancelled'];
  v_list text;
begin
  for v_con in
    select c.conname from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.notifications'::regclass and c.contype = 'c'
      and a.attname = 'type' and array_length(c.conkey, 1) = 1
  loop
    v_found := true;
    execute format('alter table public.notifications drop constraint %I', v_con.conname);
  end loop;
  if v_found then
    select string_agg(quote_literal(x), ', ' order by x) into v_list
    from (select unnest(v_values) as x
          union select distinct type::text from public.notifications where type is not null) s;
    execute format('alter table public.notifications add constraint notifications_type_check check (type in (%s))', v_list);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. applicant_apply()
-- -----------------------------------------------------------------------------
create or replace function public.applicant_apply(p_job_id uuid, p_resume_id uuid default null)
returns table (application_id uuid, status text, applied_at timestamptz, already_applied boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_me record;
  v_job record;
  v_existing record;
  v_id uuid;
  v_at timestamptz;
begin
  select p.role, p.is_suspended into v_me from public.profiles p where p.id = auth.uid();
  if not found or v_me.role <> 'employee' then
    raise exception 'Only applicant accounts can apply for jobs.' using errcode = '42501';
  end if;
  if v_me.is_suspended then
    raise exception 'Your account is suspended.' using errcode = '42501';
  end if;

  select j.id, j.title::text as title, j.company::text as company, j.status::text as status, j.deadline
    into v_job from public.jobs j where j.id = p_job_id;
  if not found or v_job.status <> 'active' then
    raise exception 'This job is not accepting applications.' using errcode = '22023';
  end if;
  if v_job.deadline is not null and v_job.deadline::date < (now() at time zone 'utc')::date then
    raise exception 'The application deadline for this job has passed.' using errcode = '22023';
  end if;

  select a.id, a.status::text as status, a.applied_at into v_existing
  from public.applications a where a.job_id = p_job_id and a.employee_id = auth.uid()
  limit 1;
  if found then
    return query select v_existing.id, v_existing.status, v_existing.applied_at, true;
    return;
  end if;

  if p_resume_id is not null and not exists (
    select 1 from public.resumes r where r.id = p_resume_id and r.employee_id = auth.uid()) then
    raise exception 'That resume was not found in your account.' using errcode = '42501';
  end if;

  begin
    insert into public.applications (job_id, employee_id, resume_id, status)
    values (p_job_id, auth.uid(), p_resume_id, 'submitted')
    returning id, applications.applied_at into v_id, v_at;
  exception when unique_violation then
    -- Another tab/request applied at the same moment: return that application.
    select a.id, a.status::text as status, a.applied_at into v_existing
    from public.applications a where a.job_id = p_job_id and a.employee_id = auth.uid();
    return query select v_existing.id, v_existing.status, v_existing.applied_at, true;
    return;
  end;

  insert into public.notifications (user_id, type, message)
  values (auth.uid(), 'application_submitted',
          format('Your application for “%s” at %s was submitted.', v_job.title, v_job.company));

  return query select v_id, 'submitted'::text, v_at, false;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Resume retention (row + storage file)
-- -----------------------------------------------------------------------------
create or replace function public.resumes_keep_attached()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if (session_user in ('postgres', 'supabase_admin') or current_user = 'service_role') then
    return old;
  end if;
  if exists (select 1 from public.applications a where a.resume_id = old.id) then
    raise exception 'This resume is attached to a submitted application, so it is kept for the recruiter. Upload a new resume instead.'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

drop trigger if exists resumes_keep_attached on public.resumes;
create trigger resumes_keep_attached
  before delete on public.resumes
  for each row execute function public.resumes_keep_attached();

create or replace function public.resume_object_is_attached(p_object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.resumes r
                 join public.applications a on a.resume_id = r.id
                 where r.storage_path = p_object_name);
$$;
revoke all on function public.resume_object_is_attached(text) from public, anon;
grant execute on function public.resume_object_is_attached(text) to authenticated;

-- RESTRICTIVE policies are AND-ed with every other policy, so no existing
-- policy can delete or overwrite a file that is attached to an application.
drop policy if exists "resumes_keep_attached_files_delete" on storage.objects;
create policy "resumes_keep_attached_files_delete" on storage.objects
  as restrictive for delete to authenticated
  using (bucket_id <> 'resumes' or not public.resume_object_is_attached(name));

drop policy if exists "resumes_keep_attached_files_update" on storage.objects;
create policy "resumes_keep_attached_files_update" on storage.objects
  as restrictive for update to authenticated
  using (bucket_id <> 'resumes' or not public.resume_object_is_attached(name));

-- -----------------------------------------------------------------------------
-- 6. Resume display names
-- -----------------------------------------------------------------------------
alter table public.resumes add column if not exists display_name text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'resumes_display_name_check' and conrelid = 'public.resumes'::regclass) then
    alter table public.resumes add constraint resumes_display_name_check
      check (display_name is null or char_length(trim(display_name)) between 1 and 80);
  end if;
end $$;

create or replace function public.applicant_rename_resume(p_resume_id uuid, p_display_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := nullif(trim(coalesce(p_display_name, '')), '');
begin
  if v_name is not null and char_length(v_name) > 80 then
    raise exception 'Keep the name under 80 characters.' using errcode = '22023';
  end if;
  update public.resumes set display_name = v_name
  where id = p_resume_id and employee_id = auth.uid();
  if not found then
    raise exception 'Resume not found in your account.' using errcode = '42501';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Public company information for job listings
-- -----------------------------------------------------------------------------
create or replace function public.get_company_profiles(p_ids uuid[])
returns table (id uuid, company_name text, company_logo_url text, company_website text, company_description text, company_location text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(cardinality(p_ids), 0) > 100 then
    raise exception 'Too many ids (max 100).' using errcode = '22023';
  end if;
  return query
    select p.id, p.company_name::text, p.company_logo_url::text, p.company_website::text,
           p.company_description::text, p.company_location::text
    from public.profiles p
    where p.id = any (p_ids) and p.role = 'recruiter' and p.is_suspended = false;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Applicant dashboard numbers + history (own data only)
-- -----------------------------------------------------------------------------
create or replace function public.applicant_dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  return (
    with apps as (select id, status from public.applications where employee_id = v_me)
    select jsonb_build_object(
      'applications', (select count(*) from apps),
      'submitted',    (select count(*) from apps where status = 'submitted'),
      'reviewed',     (select count(*) from apps where status = 'reviewed'),
      'shortlisted',  (select count(*) from apps where status = 'shortlisted'),
      'interview',    (select count(*) from apps where status = 'interview'),
      'hired',        (select count(*) from apps where status = 'hired'),
      'rejected',     (select count(*) from apps where status = 'rejected'),
      'saved',        (select count(*) from public.saved_jobs where employee_id = v_me),
      'resumes',      (select count(*) from public.resumes where employee_id = v_me),
      'interviews_upcoming', (select count(*) from public.interviews i join apps a on a.id = i.application_id
                              where i.status = 'scheduled' and i.scheduled_at >= now()),
      'unread_notifications', (select count(*) from public.notifications where user_id = v_me and read_at is null)
    )
  );
end;
$$;

-- History for the applicant's own application, without recruiters' private notes.
create or replace function public.applicant_application_history(p_application_id uuid)
returns table (event_type text, from_status text, to_status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.applications a where a.id = p_application_id and a.employee_id = auth.uid()) then
    raise exception 'Application not found.' using errcode = '42501';
  end if;
  return query
    select e.event_type, e.from_status, e.to_status, e.created_at
    from public.application_events e
    where e.application_id = p_application_id and e.event_type <> 'note'
    order by e.created_at;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.applicant_apply(uuid, uuid)',
    'public.applicant_rename_resume(uuid, text)',
    'public.applicant_dashboard_stats()',
    'public.applicant_application_history(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Company info is public listing information (same as what the job post shows).
revoke all on function public.get_company_profiles(uuid[]) from public;
grant execute on function public.get_company_profiles(uuid[]) to anon, authenticated;

create index if not exists saved_jobs_employee_created_idx on public.saved_jobs (employee_id, created_at desc);
create index if not exists jobs_active_created_idx on public.jobs (created_at desc) where status = 'active';

commit;

notify pgrst, 'reload schema';
