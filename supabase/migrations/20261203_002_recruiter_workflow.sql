-- =============================================================================
-- Job Lagbe — Recruiter workflow (applications, interviews, notifications)
-- File: supabase/migrations/20261203_002_recruiter_workflow.sql
--
-- REQUIRES: 20261202_001_admin_dashboard.sql (uses is_admin() and
--           profiles.is_suspended). Run that one first.
--
-- WHAT THIS DOES (additive; no rows are deleted or rewritten):
--   1. Helper functions for recruiter ownership checks (used by RLS).
--   2. Application statuses: submitted → reviewed → shortlisted → interview
--      → hired / rejected (any status already present in your data is kept
--      allowed, so existing rows never break).
--   3. Interview fields: end time, online/in-person, meeting link, location,
--      notes, timezone, cancellation info. Interview statuses: scheduled,
--      completed, cancelled, no_show. One active interview per application.
--   4. application_events: real, recorded history of each application.
--   5. Guards: recruiters can only touch their own jobs/applications;
--      applicants can only create 'submitted' applications for active jobs;
--      jobs with applications cannot be deleted.
--   6. Notifications: applicants/recruiters read only their own; they can only
--      mark them read; new notifications are created by trusted functions.
--   7. RLS: recruiters can read applicant profiles, application history,
--      interviews, and ONLY the resume attached to an application for their job
--      (database row + storage file).
--   8. RPC functions used by the recruiter dashboard (each re-checks ownership
--      and writes status + history + notification in ONE transaction).
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
-- =============================================================================

begin;

do $$
begin
  if to_regprocedure('public.is_admin()') is null then
    raise exception 'Run 20261202_001_admin_dashboard.sql first (public.is_admin() is missing).';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 0. Helper (temporary, this session only): allow a set of values in a text
--    column's CHECK constraint, keeping any values already present in the data.
-- -----------------------------------------------------------------------------
create or replace function pg_temp.jl_allow_values(
  p_table text, p_column text, p_values text[], p_constraint text, p_add_if_missing boolean
) returns void
language plpgsql
as $$
declare
  v_existing text[];
  v_con record;
  v_found boolean := false;
  v_list text;
begin
  execute format('select coalesce(array_agg(distinct %I::text), ''{}'') from public.%I where %I is not null',
                 p_column, p_table, p_column)
    into v_existing;

  for v_con in
    select c.conname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = format('public.%I', p_table)::regclass
      and c.contype = 'c'
      and a.attname = p_column
      and array_length(c.conkey, 1) = 1
  loop
    v_found := true;
    execute format('alter table public.%I drop constraint %I', p_table, v_con.conname);
  end loop;

  if v_found or p_add_if_missing then
    select string_agg(quote_literal(x), ', ' order by x) into v_list
    from (select unnest(p_values || v_existing) as x group by 1) s;
    execute format('alter table public.%I add constraint %I check (%I in (%s))',
                   p_table, p_constraint, p_column, v_list);
  end if;

  if exists (select unnest(v_existing) except select unnest(p_values)) then
    raise notice '%.% keeps legacy values: %', p_table, p_column,
      (select array_agg(x) from (select unnest(v_existing) except select unnest(p_values)) t(x));
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. Ownership helpers (SECURITY DEFINER so RLS policies don't recurse)
-- -----------------------------------------------------------------------------
create or replace function public.is_active_recruiter()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = auth.uid() and p.role = 'recruiter' and p.is_suspended = false);
$$;

create or replace function public.recruiter_owns_application(p_application_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a
                 join public.jobs j on j.id = a.job_id
                 where a.id = p_application_id and j.recruiter_id = auth.uid());
$$;

create or replace function public.recruiter_can_view_applicant(p_employee_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a
                 join public.jobs j on j.id = a.job_id
                 where a.employee_id = p_employee_id and j.recruiter_id = auth.uid());
$$;

-- A recruiter may read a resume ONLY if it is the resume attached to an
-- application for one of their jobs (applications.resume_id is authoritative).
create or replace function public.recruiter_can_view_resume(p_resume_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a
                 join public.jobs j on j.id = a.job_id
                 where a.resume_id = p_resume_id and j.recruiter_id = auth.uid());
$$;

create or replace function public.recruiter_can_view_resume_object(p_object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.resumes r
                 join public.applications a on a.resume_id = r.id
                 join public.jobs j on j.id = a.job_id
                 where r.storage_path = p_object_name and j.recruiter_id = auth.uid());
$$;

create or replace function public.applicant_owns_application(p_application_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.applications a
                 where a.id = p_application_id and a.employee_id = auth.uid());
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.is_active_recruiter()',
    'public.recruiter_owns_application(uuid)',
    'public.recruiter_can_view_applicant(uuid)',
    'public.recruiter_can_view_resume(uuid)',
    'public.recruiter_can_view_resume_object(text)',
    'public.applicant_owns_application(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Application statuses
-- -----------------------------------------------------------------------------
select pg_temp.jl_allow_values(
  'applications', 'status',
  array['submitted', 'reviewed', 'shortlisted', 'interview', 'hired', 'rejected'],
  'applications_status_check', true);

alter table public.applications alter column status set default 'submitted';

-- -----------------------------------------------------------------------------
-- 3. Interview fields and statuses
-- -----------------------------------------------------------------------------
alter table public.interviews
  add column if not exists ends_at timestamptz,
  add column if not exists interview_mode text,
  add column if not exists meeting_url text,
  add column if not exists location text,
  add column if not exists notes text,
  add column if not exists timezone text,
  add column if not exists created_by uuid references public.profiles (id) on delete set null,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'interviews_mode_check' and conrelid = 'public.interviews'::regclass) then
    alter table public.interviews add constraint interviews_mode_check
      check (interview_mode is null or interview_mode in ('online', 'in_person'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'interviews_time_order_check' and conrelid = 'public.interviews'::regclass) then
    alter table public.interviews add constraint interviews_time_order_check
      check (ends_at is null or ends_at > scheduled_at);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'interviews_text_length_check' and conrelid = 'public.interviews'::regclass) then
    alter table public.interviews add constraint interviews_text_length_check
      check (coalesce(char_length(notes), 0) <= 2000
         and coalesce(char_length(location), 0) <= 300
         and coalesce(char_length(meeting_url), 0) <= 500
         and coalesce(char_length(cancel_reason), 0) <= 500);
  end if;
end $$;

select pg_temp.jl_allow_values(
  'interviews', 'status',
  array['scheduled', 'completed', 'cancelled', 'no_show'],
  'interviews_status_check', true);

alter table public.interviews alter column status set default 'scheduled';

create index if not exists interviews_application_id_idx on public.interviews (application_id);
create index if not exists interviews_scheduled_at_idx on public.interviews (scheduled_at);

-- One active (scheduled) interview per application. Skipped with a notice if
-- existing data already has duplicates.
do $$
begin
  if exists (select application_id from public.interviews where status = 'scheduled'
             group by application_id having count(*) > 1) then
    raise notice 'Skipped unique index: some applications already have more than one scheduled interview.';
  else
    create unique index if not exists interviews_one_active_per_application
      on public.interviews (application_id) where status = 'scheduled';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Application history
-- -----------------------------------------------------------------------------
create table if not exists public.application_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.applications (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  event_type text not null check (event_type in (
    'submitted', 'status_changed', 'interview_scheduled', 'interview_rescheduled',
    'interview_cancelled', 'interview_completed', 'interview_no_show', 'note')),
  from_status text,
  to_status text,
  interview_id uuid references public.interviews (id) on delete set null,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists application_events_application_idx on public.application_events (application_id, created_at);

alter table public.application_events enable row level security;
revoke insert, update, delete on public.application_events from anon, authenticated;
grant select on public.application_events to authenticated;

drop policy if exists "application_events_recruiter_select" on public.application_events;
create policy "application_events_recruiter_select" on public.application_events
  for select to authenticated
  using (public.recruiter_owns_application(application_id) or public.is_admin());

-- -----------------------------------------------------------------------------
-- 5a. Applications guard + history triggers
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
    select status into v_job from public.jobs where id = new.job_id;
    if not found or v_job.status <> 'active' then
      raise exception 'This job is not accepting applications.' using errcode = '42501';
    end if;
    new.status := 'submitted';
    return new;
  end if;

  -- UPDATE: identity fields never change; only the job's recruiter changes status.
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

drop trigger if exists applications_guard on public.applications;
create trigger applications_guard
  before insert or update on public.applications
  for each row execute function public.applications_guard();

create or replace function public.applications_history()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_job record;
begin
  if tg_op = 'INSERT' then
    insert into public.application_events (application_id, actor_id, event_type, to_status)
    values (new.id, coalesce(auth.uid(), new.employee_id), 'submitted', new.status);

    -- Tell the recruiter a new application arrived.
    select j.recruiter_id, j.title into v_job from public.jobs j where j.id = new.job_id;
    if v_job.recruiter_id is not null then
      insert into public.notifications (user_id, type, message)
      values (v_job.recruiter_id, 'new_application',
              format('New application received for “%s”.', v_job.title));
    end if;
  elsif new.status is distinct from old.status then
    insert into public.application_events (application_id, actor_id, event_type, from_status, to_status)
    values (new.id, auth.uid(), 'status_changed', old.status, new.status);
  end if;
  return null;
end;
$$;

revoke all on function public.applications_history() from public, anon, authenticated;

drop trigger if exists applications_history on public.applications;
create trigger applications_history
  after insert or update of status on public.applications
  for each row execute function public.applications_history();

-- -----------------------------------------------------------------------------
-- 5b. Jobs guard: recruiters manage only their own jobs; jobs with
--     applications cannot be deleted (close them instead).
-- -----------------------------------------------------------------------------
create or replace function public.jobs_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_trusted boolean := session_user in ('postgres', 'supabase_admin') or current_user = 'service_role';
begin
  if tg_op = 'DELETE' then
    if not v_trusted and not public.is_admin() and old.recruiter_id is distinct from auth.uid() then
      raise exception 'You can only delete your own jobs.' using errcode = '42501';
    end if;
    if not v_trusted and exists (select 1 from public.applications where job_id = old.id) then
      raise exception 'This job has applications. Close it instead so application history is preserved.' using errcode = '42501';
    end if;
    return old;
  end if;

  if v_trusted or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_active_recruiter() then
      raise exception 'Only active recruiter accounts can post jobs.' using errcode = '42501';
    end if;
    if new.recruiter_id is distinct from auth.uid() then
      raise exception 'Jobs must be posted under your own account.' using errcode = '42501';
    end if;
  else
    if old.recruiter_id is distinct from auth.uid() or new.recruiter_id is distinct from old.recruiter_id then
      raise exception 'You can only edit your own jobs.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_guard on public.jobs;
create trigger jobs_guard
  before insert or update or delete on public.jobs
  for each row execute function public.jobs_guard();

-- -----------------------------------------------------------------------------
-- 6. Notifications
-- -----------------------------------------------------------------------------
select pg_temp.jl_allow_values(
  'notifications', 'type',
  array['new_application', 'application_status', 'interview_scheduled', 'interview_rescheduled', 'interview_cancelled'],
  'notifications_type_check', false);

alter table public.notifications enable row level security;
-- Users may only mark their own notifications read; creation happens in trusted functions.
revoke insert, update, delete on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "notifications_mark_read_own" on public.notifications;
create policy "notifications_mark_read_own" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 7. RLS: recruiter read access (added alongside existing policies)
-- -----------------------------------------------------------------------------
drop policy if exists "recruiter_view_applicant_profiles" on public.profiles;
create policy "recruiter_view_applicant_profiles" on public.profiles
  for select to authenticated using (public.recruiter_can_view_applicant(id));

drop policy if exists "recruiter_view_job_applications" on public.applications;
create policy "recruiter_view_job_applications" on public.applications
  for select to authenticated using (public.recruiter_owns_application(id));

drop policy if exists "applicant_view_own_applications" on public.applications;
create policy "applicant_view_own_applications" on public.applications
  for select to authenticated using (employee_id = auth.uid());

drop policy if exists "recruiter_view_attached_resumes" on public.resumes;
create policy "recruiter_view_attached_resumes" on public.resumes
  for select to authenticated using (public.recruiter_can_view_resume(id));

drop policy if exists "recruiter_read_attached_resume_files" on storage.objects;
create policy "recruiter_read_attached_resume_files" on storage.objects
  for select to authenticated
  using (bucket_id = 'resumes' and public.recruiter_can_view_resume_object(name));

-- Interviews: read-only through the API; changes go through the RPCs below.
alter table public.interviews enable row level security;
revoke insert, update, delete on public.interviews from anon, authenticated;
grant select on public.interviews to authenticated;

drop policy if exists "interviews_participants_select" on public.interviews;
create policy "interviews_participants_select" on public.interviews
  for select to authenticated
  using (public.recruiter_owns_application(application_id)
         or public.applicant_owns_application(application_id)
         or public.is_admin());

-- -----------------------------------------------------------------------------
-- 8. Recruiter RPC functions
-- -----------------------------------------------------------------------------

-- Internal: format a time for notification text in the scheduler's timezone.
create or replace function public.jl_format_time(p_at timestamptz, p_tz text)
returns text language sql stable set search_path = '' as $$
  select to_char(p_at at time zone coalesce(p_tz, 'UTC'), 'Dy, DD Mon YYYY "at" HH24:MI')
         || ' (' || coalesce(p_tz, 'UTC') || ')';
$$;
revoke all on function public.jl_format_time(timestamptz, text) from public, anon, authenticated;

-- Internal: load an application the caller's job owns, locking it.
create or replace function public.jl_owned_application(p_application_id uuid)
returns table (id uuid, status text, employee_id uuid, job_id uuid, title text, company text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_recruiter() then
    raise exception 'An active recruiter account is required.' using errcode = '42501';
  end if;
  return query
    select a.id, a.status::text, a.employee_id, j.id, j.title::text, j.company::text
    from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.id = p_application_id and j.recruiter_id = auth.uid()
    for update of a;
  if not found then
    raise exception 'Application not found for your jobs.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.jl_owned_application(uuid) from public, anon, authenticated;

-- 8a. Change an application's status (+ history + applicant notification)
create or replace function public.recruiter_set_application_status(p_application_id uuid, p_status text, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_app record;
  v_message text;
begin
  select * into v_app from public.jl_owned_application(p_application_id);

  if p_status not in ('submitted', 'reviewed', 'shortlisted', 'hired', 'rejected') then
    raise exception 'Invalid status. To move to the interview stage, schedule an interview.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_note, '')) > 1000 then
    raise exception 'Note is too long (max 1000 characters).' using errcode = '22023';
  end if;
  if v_app.status = p_status then
    return v_app.status; -- nothing to do (prevents duplicate history/notifications)
  end if;

  update public.applications set status = p_status where id = p_application_id;

  if nullif(trim(p_note), '') is not null then
    insert into public.application_events (application_id, actor_id, event_type, note)
    values (p_application_id, auth.uid(), 'note', trim(p_note));
  end if;

  v_message := case p_status
    when 'reviewed'    then format('Your application for “%s” at %s has been reviewed.', v_app.title, v_app.company)
    when 'shortlisted' then format('Good news! You have been shortlisted for “%s” at %s.', v_app.title, v_app.company)
    when 'hired'       then format('Congratulations! You have been selected for “%s” at %s.', v_app.title, v_app.company)
    when 'rejected'    then format('Thank you for applying to “%s” at %s. The recruiter has decided not to move forward with your application.', v_app.title, v_app.company)
    else null
  end;
  -- Moving back from "shortlisted" to "reviewed" does not notify (avoids confusing messages).
  if v_message is not null and not (p_status = 'reviewed' and v_app.status <> 'submitted') then
    insert into public.notifications (user_id, type, message)
    values (v_app.employee_id, 'application_status', v_message);
  end if;

  return p_status;
end;
$$;

-- Internal: validate interview inputs and detect overlaps for this recruiter.
create or replace function public.jl_validate_interview(
  p_starts_at timestamptz, p_ends_at timestamptz, p_mode text, p_meeting_url text,
  p_location text, p_timezone text, p_exclude uuid, p_allow_overlap boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_clash timestamptz;
begin
  if p_starts_at is null or p_ends_at is null then
    raise exception 'Start and end time are required.' using errcode = '22023';
  end if;
  if p_starts_at <= now() then
    raise exception 'The interview must be scheduled in the future.' using errcode = '22023';
  end if;
  if p_ends_at <= p_starts_at then
    raise exception 'End time must be after the start time.' using errcode = '22023';
  end if;
  if p_ends_at - p_starts_at > interval '8 hours' then
    raise exception 'An interview cannot be longer than 8 hours.' using errcode = '22023';
  end if;
  if p_mode not in ('online', 'in_person') then
    raise exception 'Interview type must be online or in person.' using errcode = '22023';
  end if;
  if p_mode = 'online' and (p_meeting_url is null or p_meeting_url !~* '^https?://[^\s]+$') then
    raise exception 'A valid meeting link (http or https) is required for online interviews.' using errcode = '22023';
  end if;
  if p_mode = 'in_person' and nullif(trim(coalesce(p_location, '')), '') is null then
    raise exception 'A location is required for in-person interviews.' using errcode = '22023';
  end if;
  if p_timezone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown timezone: %', coalesce(p_timezone, '(none)') using errcode = '22023';
  end if;

  if not coalesce(p_allow_overlap, false) then
    select i.scheduled_at into v_clash
    from public.interviews i
    join public.applications a on a.id = i.application_id
    join public.jobs j on j.id = a.job_id
    where j.recruiter_id = auth.uid()
      and i.status = 'scheduled'
      and (p_exclude is null or i.id <> p_exclude)
      and tstzrange(i.scheduled_at, coalesce(i.ends_at, i.scheduled_at + interval '30 minutes'))
          && tstzrange(p_starts_at, p_ends_at)
    order by i.scheduled_at
    limit 1;
    if found then
      raise exception 'You already have an interview at % that overlaps this time.', public.jl_format_time(v_clash, p_timezone)
        using errcode = 'JL409';
    end if;
  end if;
end;
$$;
revoke all on function public.jl_validate_interview(timestamptz, timestamptz, text, text, text, text, uuid, boolean) from public, anon, authenticated;

-- 8b. Schedule an interview
create or replace function public.recruiter_schedule_interview(
  p_application_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_mode text, p_meeting_url text default null, p_location text default null,
  p_notes text default null, p_timezone text default 'UTC', p_allow_overlap boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_app record;
  v_id uuid;
  v_where text;
begin
  select * into v_app from public.jl_owned_application(p_application_id);

  if v_app.status in ('hired', 'rejected') then
    raise exception 'This application is already %. Change its status before scheduling an interview.', v_app.status
      using errcode = '22023';
  end if;
  if exists (select 1 from public.interviews where application_id = p_application_id and status = 'scheduled') then
    raise exception 'This applicant already has a scheduled interview for this job. Reschedule it instead.'
      using errcode = '23505';
  end if;

  perform public.jl_validate_interview(p_starts_at, p_ends_at, p_mode, p_meeting_url, p_location, p_timezone, null, p_allow_overlap);

  insert into public.interviews (application_id, scheduled_at, ends_at, status, interview_mode, meeting_url, location, notes, timezone, created_by, updated_at)
  values (p_application_id, p_starts_at, p_ends_at, 'scheduled', p_mode,
          case when p_mode = 'online' then trim(p_meeting_url) end,
          case when p_mode = 'in_person' then trim(p_location) end,
          nullif(trim(coalesce(p_notes, '')), ''), p_timezone, auth.uid(), now())
  returning id into v_id;

  if v_app.status in ('submitted', 'reviewed', 'shortlisted') then
    update public.applications set status = 'interview' where id = p_application_id;
  end if;

  insert into public.application_events (application_id, actor_id, event_type, interview_id)
  values (p_application_id, auth.uid(), 'interview_scheduled', v_id);

  v_where := case when p_mode = 'online' then 'Online: ' || trim(p_meeting_url) else 'Location: ' || trim(p_location) end;
  insert into public.notifications (user_id, type, message)
  values (v_app.employee_id, 'interview_scheduled',
          format('Interview scheduled for “%s” at %s on %s. %s', v_app.title, v_app.company,
                 public.jl_format_time(p_starts_at, p_timezone), v_where));
  return v_id;
end;
$$;

-- Internal: load an interview the caller's job owns, locking it.
create or replace function public.jl_owned_interview(p_interview_id uuid)
returns table (id uuid, application_id uuid, status text, scheduled_at timestamptz, timezone text, employee_id uuid, title text, company text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_recruiter() then
    raise exception 'An active recruiter account is required.' using errcode = '42501';
  end if;
  return query
    select i.id, i.application_id, i.status::text, i.scheduled_at, i.timezone, a.employee_id, j.title::text, j.company::text
    from public.interviews i
    join public.applications a on a.id = i.application_id
    join public.jobs j on j.id = a.job_id
    where i.id = p_interview_id and j.recruiter_id = auth.uid()
    for update of i;
  if not found then
    raise exception 'Interview not found for your jobs.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.jl_owned_interview(uuid) from public, anon, authenticated;

-- 8c. Reschedule / edit a scheduled interview
create or replace function public.recruiter_reschedule_interview(
  p_interview_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_mode text, p_meeting_url text default null, p_location text default null,
  p_notes text default null, p_timezone text default 'UTC', p_allow_overlap boolean default false
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_iv record;
  v_where text;
begin
  select * into v_iv from public.jl_owned_interview(p_interview_id);
  if v_iv.status <> 'scheduled' then
    raise exception 'Only scheduled interviews can be rescheduled (this one is %).', v_iv.status using errcode = '22023';
  end if;

  perform public.jl_validate_interview(p_starts_at, p_ends_at, p_mode, p_meeting_url, p_location, p_timezone, p_interview_id, p_allow_overlap);

  update public.interviews set
    scheduled_at = p_starts_at, ends_at = p_ends_at, interview_mode = p_mode,
    meeting_url = case when p_mode = 'online' then trim(p_meeting_url) end,
    location = case when p_mode = 'in_person' then trim(p_location) end,
    notes = nullif(trim(coalesce(p_notes, '')), ''), timezone = p_timezone, updated_at = now()
  where id = p_interview_id;

  insert into public.application_events (application_id, actor_id, event_type, interview_id)
  values (v_iv.application_id, auth.uid(), 'interview_rescheduled', p_interview_id);

  v_where := case when p_mode = 'online' then 'Online: ' || trim(p_meeting_url) else 'Location: ' || trim(p_location) end;
  insert into public.notifications (user_id, type, message)
  values (v_iv.employee_id, 'interview_rescheduled',
          format('Your interview for “%s” at %s has been rescheduled to %s. %s', v_iv.title, v_iv.company,
                 public.jl_format_time(p_starts_at, p_timezone), v_where));
end;
$$;

-- 8d. Cancel / complete / mark no-show
create or replace function public.recruiter_set_interview_status(p_interview_id uuid, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_iv record;
begin
  select * into v_iv from public.jl_owned_interview(p_interview_id);
  if p_status not in ('completed', 'cancelled', 'no_show') then
    raise exception 'Invalid interview status.' using errcode = '22023';
  end if;
  if v_iv.status <> 'scheduled' then
    raise exception 'This interview is already %.', v_iv.status using errcode = '22023';
  end if;
  if p_status in ('completed', 'no_show') and v_iv.scheduled_at > now() then
    raise exception 'An interview can only be marked % after its start time.', replace(p_status, '_', '-') using errcode = '22023';
  end if;
  if char_length(coalesce(p_reason, '')) > 500 then
    raise exception 'Reason is too long (max 500 characters).' using errcode = '22023';
  end if;

  update public.interviews set
    status = p_status, updated_at = now(),
    cancelled_at = case when p_status = 'cancelled' then now() end,
    cancel_reason = case when p_status = 'cancelled' then nullif(trim(coalesce(p_reason, '')), '') end
  where id = p_interview_id;

  insert into public.application_events (application_id, actor_id, event_type, interview_id, note)
  values (v_iv.application_id, auth.uid(),
          case p_status when 'cancelled' then 'interview_cancelled' when 'completed' then 'interview_completed' else 'interview_no_show' end,
          p_interview_id, nullif(trim(coalesce(p_reason, '')), ''));

  if p_status = 'cancelled' then
    insert into public.notifications (user_id, type, message)
    values (v_iv.employee_id, 'interview_cancelled',
            format('Your interview for “%s” at %s on %s has been cancelled.%s', v_iv.title, v_iv.company,
                   public.jl_format_time(v_iv.scheduled_at, v_iv.timezone),
                   coalesce(' Reason: ' || nullif(trim(coalesce(p_reason, '')), ''), '')));
  end if;
end;
$$;

-- 8e. Delete own job safely (no applications; removes bookmarks first)
create or replace function public.recruiter_delete_job(p_job_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_saved integer;
begin
  if not public.is_active_recruiter() then
    raise exception 'An active recruiter account is required.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.jobs where id = p_job_id and recruiter_id = auth.uid()) then
    raise exception 'Job not found among your jobs.' using errcode = '42501';
  end if;
  if exists (select 1 from public.applications where job_id = p_job_id) then
    raise exception 'This job has applications. Close it instead so application history is preserved.' using errcode = '42501';
  end if;
  delete from public.saved_jobs where job_id = p_job_id;
  get diagnostics v_saved = row_count;
  delete from public.jobs where id = p_job_id and recruiter_id = auth.uid();
  return v_saved;
end;
$$;

-- 8f. Recruiter dashboard totals (only the caller's own data)
create or replace function public.recruiter_dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if not public.is_active_recruiter() then
    raise exception 'An active recruiter account is required.' using errcode = '42501';
  end if;
  return (
    with my_jobs as (select id, status from public.jobs where recruiter_id = v_me),
         my_apps as (select a.id, a.status, a.applied_at from public.applications a join my_jobs j on j.id = a.job_id),
         my_ivs  as (select i.status, i.scheduled_at from public.interviews i join my_apps a on a.id = i.application_id)
    select jsonb_build_object(
      'jobs',            (select count(*) from my_jobs),
      'jobs_active',     (select count(*) from my_jobs where status = 'active'),
      'jobs_draft',      (select count(*) from my_jobs where status = 'draft'),
      'jobs_closed',     (select count(*) from my_jobs where status = 'closed'),
      'applications',    (select count(*) from my_apps),
      'applications_7d', (select count(*) from my_apps where applied_at >= now() - interval '7 days'),
      'submitted',       (select count(*) from my_apps where status = 'submitted'),
      'reviewed',        (select count(*) from my_apps where status = 'reviewed'),
      'shortlisted',     (select count(*) from my_apps where status = 'shortlisted'),
      'interview',       (select count(*) from my_apps where status = 'interview'),
      'hired',           (select count(*) from my_apps where status = 'hired'),
      'rejected',        (select count(*) from my_apps where status = 'rejected'),
      'interviews_scheduled', (select count(*) from my_ivs where status = 'scheduled'),
      'interviews_upcoming',  (select count(*) from my_ivs where status = 'scheduled' and scheduled_at >= now()),
      'interviews_next_7d',   (select count(*) from my_ivs where status = 'scheduled' and scheduled_at >= now() and scheduled_at < now() + interval '7 days')
    )
  );
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.recruiter_set_application_status(uuid, text, text)',
    'public.recruiter_schedule_interview(uuid, timestamptz, timestamptz, text, text, text, text, text, boolean)',
    'public.recruiter_reschedule_interview(uuid, timestamptz, timestamptz, text, text, text, text, text, boolean)',
    'public.recruiter_set_interview_status(uuid, text, text)',
    'public.recruiter_delete_job(uuid)',
    'public.recruiter_dashboard_stats()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';
