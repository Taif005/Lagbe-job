-- =============================================================================
-- Job Lagbe — Admin operations: application status, interviews, reports,
-- platform settings
-- File: supabase/migrations/20261204_003_admin_operations.sql
--
-- REQUIRES: 001_admin_dashboard.sql and 002_recruiter_workflow.sql (both are
--           already applied on your project).
--
-- WHAT THIS DOES (additive; nothing is deleted):
--   1. Admin RPCs to change an application's status and to reschedule /
--      cancel / complete interviews. Each one checks is_admin(), writes the
--      change + application history + applicant notification + an audit-log
--      row in ONE transaction.
--   2. admin_dashboard_stats() now also returns interview counts.
--   3. Report functions: daily applicant/recruiter/interview series and an
--      interview status summary.
--   4. platform_settings: a single row of public site settings (support
--      contact details + an optional announcement banner). Everyone can read
--      the public fields only; only admins can change them; every change is
--      audit-logged. Re-running never overwrites existing settings.
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
-- =============================================================================

begin;

do $$
begin
  if to_regprocedure('public.is_admin()') is null
     or to_regclass('public.application_events') is null
     or to_regprocedure('public.jl_validate_interview(timestamptz, timestamptz, text, text, text, text, uuid, boolean)') is null then
    raise exception 'Run 20261202_001_admin_dashboard.sql and 20261203_002_recruiter_workflow.sql first.';
  end if;
end $$;

-- Internal: write an audit row (called only from SECURITY DEFINER functions).
create or replace function public.jl_admin_audit(p_action text, p_table text, p_target text, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_log (admin_id, action, target_table, target_id, details)
  values (auth.uid(), p_action, p_table, p_target, coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function public.jl_admin_audit(text, text, text, jsonb) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1a. Admin: change an application's status
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_application_status(p_application_id uuid, p_status text, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_app record;
  v_message text;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if p_status not in ('submitted', 'reviewed', 'shortlisted', 'hired', 'rejected') then
    raise exception 'Invalid status. The interview stage is set by scheduling an interview.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_note, '')) > 1000 then
    raise exception 'Note is too long (max 1000 characters).' using errcode = '22023';
  end if;

  select a.id, a.status::text as status, a.employee_id, j.title::text as title, j.company::text as company
    into v_app
  from public.applications a join public.jobs j on j.id = a.job_id
  where a.id = p_application_id
  for update of a;
  if not found then
    raise exception 'Application not found.' using errcode = 'P0002';
  end if;
  if v_app.status = p_status then
    return v_app.status;
  end if;

  update public.applications set status = p_status where id = p_application_id;  -- history trigger records it

  insert into public.application_events (application_id, actor_id, event_type, note)
  values (p_application_id, auth.uid(), 'note',
          'Status changed by an administrator' || coalesce(': ' || nullif(trim(coalesce(p_note, '')), ''), '.'));

  v_message := case p_status
    when 'shortlisted' then format('Good news! You have been shortlisted for “%s” at %s.', v_app.title, v_app.company)
    when 'hired'       then format('Congratulations! You have been selected for “%s” at %s.', v_app.title, v_app.company)
    when 'rejected'    then format('Thank you for applying to “%s” at %s. The application will not move forward.', v_app.title, v_app.company)
    when 'reviewed'    then case when v_app.status = 'submitted' then format('Your application for “%s” at %s has been reviewed.', v_app.title, v_app.company) end
    else null
  end;
  if v_message is not null then
    insert into public.notifications (user_id, type, message) values (v_app.employee_id, 'application_status', v_message);
  end if;

  perform public.jl_admin_audit('application_status', 'applications', p_application_id::text,
    jsonb_build_object('before', jsonb_build_object('status', v_app.status),
                       'after', jsonb_build_object('status', p_status),
                       'job', v_app.title, 'note', nullif(trim(coalesce(p_note, '')), '')));
  return p_status;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1b. Admin: reschedule an interview
-- -----------------------------------------------------------------------------
create or replace function public.admin_reschedule_interview(
  p_interview_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_mode text, p_meeting_url text default null, p_location text default null,
  p_notes text default null, p_timezone text default 'UTC'
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_iv record;
  v_where text;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  select i.id, i.application_id, i.status::text as status, i.scheduled_at, a.employee_id, j.title::text as title, j.company::text as company
    into v_iv
  from public.interviews i
  join public.applications a on a.id = i.application_id
  join public.jobs j on j.id = a.job_id
  where i.id = p_interview_id
  for update of i;
  if not found then
    raise exception 'Interview not found.' using errcode = 'P0002';
  end if;
  if v_iv.status <> 'scheduled' then
    raise exception 'Only scheduled interviews can be rescheduled (this one is %).', v_iv.status using errcode = '22023';
  end if;

  -- Same validation as recruiters; overlap is not checked for admins.
  perform public.jl_validate_interview(p_starts_at, p_ends_at, p_mode, p_meeting_url, p_location, p_timezone, p_interview_id, true);

  update public.interviews set
    scheduled_at = p_starts_at, ends_at = p_ends_at, interview_mode = p_mode,
    meeting_url = case when p_mode = 'online' then trim(p_meeting_url) end,
    location = case when p_mode = 'in_person' then trim(p_location) end,
    notes = nullif(trim(coalesce(p_notes, '')), ''), timezone = p_timezone, updated_at = now()
  where id = p_interview_id;

  insert into public.application_events (application_id, actor_id, event_type, interview_id, note)
  values (v_iv.application_id, auth.uid(), 'interview_rescheduled', p_interview_id, 'Rescheduled by an administrator.');

  v_where := case when p_mode = 'online' then 'Online: ' || trim(p_meeting_url) else 'Location: ' || trim(p_location) end;
  insert into public.notifications (user_id, type, message)
  values (v_iv.employee_id, 'interview_rescheduled',
          format('Your interview for “%s” at %s has been rescheduled to %s. %s', v_iv.title, v_iv.company,
                 public.jl_format_time(p_starts_at, p_timezone), v_where));

  perform public.jl_admin_audit('interview_reschedule', 'interviews', p_interview_id::text,
    jsonb_build_object('before', jsonb_build_object('scheduled_at', v_iv.scheduled_at),
                       'after', jsonb_build_object('scheduled_at', p_starts_at, 'mode', p_mode),
                       'job', v_iv.title));
end;
$$;

-- -----------------------------------------------------------------------------
-- 1c. Admin: cancel / complete / mark no-show
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_interview_status(p_interview_id uuid, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_iv record;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if p_status not in ('completed', 'cancelled', 'no_show') then
    raise exception 'Invalid interview status.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_reason, '')) > 500 then
    raise exception 'Reason is too long (max 500 characters).' using errcode = '22023';
  end if;
  select i.id, i.application_id, i.status::text as status, i.scheduled_at, i.timezone, a.employee_id, j.title::text as title, j.company::text as company
    into v_iv
  from public.interviews i
  join public.applications a on a.id = i.application_id
  join public.jobs j on j.id = a.job_id
  where i.id = p_interview_id
  for update of i;
  if not found then
    raise exception 'Interview not found.' using errcode = 'P0002';
  end if;
  if v_iv.status <> 'scheduled' then
    raise exception 'This interview is already %.', v_iv.status using errcode = '22023';
  end if;
  if p_status in ('completed', 'no_show') and v_iv.scheduled_at > now() then
    raise exception 'An interview can only be marked % after its start time.', replace(p_status, '_', '-') using errcode = '22023';
  end if;

  update public.interviews set
    status = p_status, updated_at = now(),
    cancelled_at = case when p_status = 'cancelled' then now() end,
    cancel_reason = case when p_status = 'cancelled' then nullif(trim(coalesce(p_reason, '')), '') end
  where id = p_interview_id;

  insert into public.application_events (application_id, actor_id, event_type, interview_id, note)
  values (v_iv.application_id, auth.uid(),
          case p_status when 'cancelled' then 'interview_cancelled' when 'completed' then 'interview_completed' else 'interview_no_show' end,
          p_interview_id,
          'By an administrator' || coalesce(': ' || nullif(trim(coalesce(p_reason, '')), ''), '.'));

  if p_status = 'cancelled' then
    insert into public.notifications (user_id, type, message)
    values (v_iv.employee_id, 'interview_cancelled',
            format('Your interview for “%s” at %s on %s has been cancelled.%s', v_iv.title, v_iv.company,
                   public.jl_format_time(v_iv.scheduled_at, v_iv.timezone),
                   coalesce(' Reason: ' || nullif(trim(coalesce(p_reason, '')), ''), '')));
  end if;

  perform public.jl_admin_audit('interview_' || p_status, 'interviews', p_interview_id::text,
    jsonb_build_object('before', jsonb_build_object('status', v_iv.status),
                       'after', jsonb_build_object('status', p_status),
                       'job', v_iv.title, 'reason', nullif(trim(coalesce(p_reason, '')), '')));
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Dashboard totals (same signature; adds interview counts)
-- -----------------------------------------------------------------------------
create or replace function public.admin_dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'users',            (select count(*) from public.profiles),
    'applicants',       (select count(*) from public.profiles where role = 'employee'),
    'recruiters',       (select count(*) from public.profiles where role = 'recruiter'),
    'admins',           (select count(*) from public.profiles where role = 'admin'),
    'suspended',        (select count(*) from public.profiles where is_suspended),
    'users_7d',         (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'jobs',             (select count(*) from public.jobs),
    'jobs_active',      (select count(*) from public.jobs where status = 'active'),
    'jobs_draft',       (select count(*) from public.jobs where status = 'draft'),
    'jobs_closed',      (select count(*) from public.jobs where status = 'closed'),
    'applications',     (select count(*) from public.applications),
    'applications_7d',  (select count(*) from public.applications where applied_at >= now() - interval '7 days'),
    'resumes',          (select count(*) from public.resumes),
    'messages',         (select count(*) from public.contact_messages),
    'messages_new',     (select count(*) from public.contact_messages where status = 'new'),
    'interviews_upcoming', (select count(*) from public.interviews where status = 'scheduled' and scheduled_at >= now()),
    'interviews_next_7d',  (select count(*) from public.interviews where status = 'scheduled' and scheduled_at >= now() and scheduled_at < now() + interval '7 days'),
    'interviews_total',    (select count(*) from public.interviews)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Reports
-- -----------------------------------------------------------------------------
create or replace function public.admin_role_series(p_from date, p_to date)
returns table (day date, applicants bigint, recruiters bigint, interviews bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Invalid date range (max 366 days).' using errcode = '22023';
  end if;
  return query
  with days as (select generate_series(p_from, p_to, interval '1 day')::date as d),
  r as (
    select (p.created_at at time zone 'utc')::date as d,
           count(*) filter (where p.role = 'employee') as ap,
           count(*) filter (where p.role = 'recruiter') as rc
    from public.profiles p
    where p.created_at >= p_from::timestamp at time zone 'utc'
      and p.created_at < (p_to + 1)::timestamp at time zone 'utc'
    group by 1
  ),
  i as (
    select (x.scheduled_at at time zone 'utc')::date as d, count(*) as c
    from public.interviews x
    where x.scheduled_at >= p_from::timestamp at time zone 'utc'
      and x.scheduled_at < (p_to + 1)::timestamp at time zone 'utc'
    group by 1
  )
  select days.d, coalesce(r.ap, 0), coalesce(r.rc, 0), coalesce(i.c, 0)
  from days left join r on r.d = days.d left join i on i.d = days.d
  order by days.d;
end;
$$;

create or replace function public.admin_interview_summary(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_start timestamptz := p_from::timestamp at time zone 'utc';
  v_end   timestamptz := (p_to + 1)::timestamp at time zone 'utc';
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'by_status', coalesce((select jsonb_object_agg(status, c) from (
        select coalesce(status, 'unknown') as status, count(*) as c from public.interviews
        where scheduled_at >= v_start and scheduled_at < v_end group by 1) s), '{}'::jsonb),
    'by_mode', coalesce((select jsonb_object_agg(m, c) from (
        select coalesce(interview_mode, 'not recorded') as m, count(*) as c from public.interviews
        where scheduled_at >= v_start and scheduled_at < v_end group by 1) s), '{}'::jsonb)
  );
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_set_application_status(uuid, text, text)',
    'public.admin_reschedule_interview(uuid, timestamptz, timestamptz, text, text, text, text, text)',
    'public.admin_set_interview_status(uuid, text, text)',
    'public.admin_dashboard_stats()',
    'public.admin_role_series(date, date)',
    'public.admin_interview_summary(date, date)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Platform settings (single row, id = 1)
-- -----------------------------------------------------------------------------
create table if not exists public.platform_settings (
  id smallint primary key default 1 check (id = 1),
  support_email text check (support_email is null or (char_length(support_email) <= 200 and support_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  support_phone text check (support_phone is null or char_length(support_phone) <= 40),
  office_address text check (office_address is null or char_length(office_address) <= 300),
  announcement text check (announcement is null or char_length(announcement) <= 300),
  announcement_active boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

insert into public.platform_settings (id) values (1) on conflict (id) do nothing;

alter table public.platform_settings enable row level security;

-- Column-level privileges: visitors and signed-in users can read ONLY the
-- public site fields (updated_by — an admin's id — is not readable from the
-- app; "who changed what" is in the admin audit log). Only the editable
-- fields can be updated, and only admins pass the update policy below.
-- updated_at / updated_by are set by the trigger, never by the browser.
revoke all on public.platform_settings from anon, authenticated;
grant select (id, support_email, support_phone, office_address, announcement, announcement_active, updated_at)
  on public.platform_settings to anon, authenticated;
grant update (support_email, support_phone, office_address, announcement, announcement_active)
  on public.platform_settings to authenticated;

drop policy if exists "platform_settings_public_read" on public.platform_settings;
create policy "platform_settings_public_read" on public.platform_settings
  for select to anon, authenticated using (true);

drop policy if exists "platform_settings_admin_update" on public.platform_settings;
create policy "platform_settings_admin_update" on public.platform_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Record who changed it (server-side, cannot be spoofed) and audit it.
create or replace function public.platform_settings_stamp()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists platform_settings_stamp on public.platform_settings;
create trigger platform_settings_stamp
  before update on public.platform_settings
  for each row execute function public.platform_settings_stamp();

drop trigger if exists audit_admin_change on public.platform_settings;
create trigger audit_admin_change
  after update on public.platform_settings
  for each row execute function public.audit_admin_change();

commit;

notify pgrst, 'reload schema';
