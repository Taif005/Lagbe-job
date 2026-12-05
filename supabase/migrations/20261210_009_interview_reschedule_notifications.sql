-- =============================================================================
-- Job Lagbe — In-app "Interview Rescheduled" notifications
-- File: supabase/migrations/20261210_009_interview_reschedule_notifications.sql
--
-- REQUIRES: migrations 002 + 003 (interviews, notifications, reschedule RPCs).
--
-- WHAT THIS DOES (no tables or columns are added; existing data is untouched):
--   1. recruiter_reschedule_interview / admin_reschedule_interview (same
--      signatures) now:
--        • do nothing when the submitted values are identical (no history row,
--          no notification → no duplicates from double clicks or re-saves);
--        • when the date/time changes, notify the applicant:
--            "Interview Rescheduled: … moved from <old time> to <new time> …"
--        • when only the link/location/instructions change, notify:
--            "Interview Details Updated: … still on <time> …"
--        • record the previous time in the application history.
--      Ownership checks are unchanged: a recruiter can only reschedule
--      interviews for their own jobs (jl_owned_interview), admins only via
--      is_admin(). The interview row is locked while it is updated, so two
--      simultaneous submissions cannot both notify.
--   2. Adds public.notifications to the Supabase Realtime publication so a
--      signed-in applicant sees new notifications immediately. Realtime
--      respects the existing RLS policy (users receive only their own rows).
--
-- Notifications are in-app only. No email service is used.
-- Safe to run more than once.
-- =============================================================================

begin;

-- Internal: build the applicant message for a reschedule (or return null when nothing changed).
create or replace function public.jl_reschedule_message(
  p_title text, p_company text,
  p_old_start timestamptz, p_old_end timestamptz, p_old_tz text, p_old_mode text, p_old_url text, p_old_location text, p_old_notes text,
  p_new_start timestamptz, p_new_end timestamptz, p_new_tz text, p_new_mode text, p_new_url text, p_new_location text, p_new_notes text
) returns text language plpgsql stable set search_path = '' as $$
declare
  v_time_changed boolean := p_old_start is distinct from p_new_start or p_old_end is distinct from p_new_end;
  v_details_changed boolean := p_old_mode is distinct from p_new_mode
    or p_old_url is distinct from p_new_url or p_old_location is distinct from p_new_location
    or p_old_notes is distinct from p_new_notes;  -- a timezone-only difference is not a change
  v_where text := case when p_new_mode = 'online' then 'Online: ' || p_new_url else 'Location: ' || p_new_location end;
begin
  if v_time_changed then
    return format('Interview Rescheduled: Your interview for “%s” at %s has moved from %s to %s. %s',
                  p_title, p_company, public.jl_format_time(p_old_start, p_old_tz), public.jl_format_time(p_new_start, p_new_tz), v_where);
  elsif v_details_changed then
    return format('Interview Details Updated: Your interview for “%s” at %s is still on %s. %s',
                  p_title, p_company, public.jl_format_time(p_new_start, p_new_tz), v_where);
  end if;
  return null;
end;
$$;
revoke all on function public.jl_reschedule_message(text, text, timestamptz, timestamptz, text, text, text, text, text, timestamptz, timestamptz, text, text, text, text, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1a. Recruiter reschedule
-- -----------------------------------------------------------------------------
create or replace function public.recruiter_reschedule_interview(
  p_interview_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_mode text, p_meeting_url text default null, p_location text default null,
  p_notes text default null, p_timezone text default 'UTC', p_allow_overlap boolean default false
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_iv record;    -- ownership + job info (row is locked by jl_owned_interview)
  v_old record;   -- current interview values
  v_url text := case when p_mode = 'online' then trim(p_meeting_url) end;
  v_loc text := case when p_mode = 'in_person' then trim(p_location) end;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_message text;
begin
  select * into v_iv from public.jl_owned_interview(p_interview_id);
  if v_iv.status <> 'scheduled' then
    raise exception 'Only scheduled interviews can be rescheduled (this one is %).', v_iv.status using errcode = '22023';
  end if;

  select i.scheduled_at, i.ends_at, i.timezone, i.interview_mode, i.meeting_url, i.location, i.notes
    into v_old from public.interviews i where i.id = p_interview_id;

  v_message := public.jl_reschedule_message(v_iv.title, v_iv.company,
    v_old.scheduled_at, v_old.ends_at, v_old.timezone, v_old.interview_mode, v_old.meeting_url, v_old.location, v_old.notes,
    p_starts_at, p_ends_at, p_timezone, p_mode, v_url, v_loc, v_notes);
  if v_message is null then
    return; -- nothing changed: no update, no history, no notification
  end if;

  perform public.jl_validate_interview(p_starts_at, p_ends_at, p_mode, p_meeting_url, p_location, p_timezone, p_interview_id, p_allow_overlap);

  update public.interviews set
    scheduled_at = p_starts_at, ends_at = p_ends_at, interview_mode = p_mode,
    meeting_url = v_url, location = v_loc, notes = v_notes, timezone = p_timezone, updated_at = now()
  where id = p_interview_id;

  insert into public.application_events (application_id, actor_id, event_type, interview_id, note)
  values (v_iv.application_id, auth.uid(), 'interview_rescheduled', p_interview_id,
          case when v_old.scheduled_at is distinct from p_starts_at or v_old.ends_at is distinct from p_ends_at
               then 'Previous time: ' || public.jl_format_time(v_old.scheduled_at, v_old.timezone)
               else 'Interview details updated (time unchanged).' end);

  insert into public.notifications (user_id, type, message)
  values (v_iv.employee_id, 'interview_rescheduled', v_message);
end;
$$;

-- -----------------------------------------------------------------------------
-- 1b. Admin reschedule (same behaviour, audited, overlap not checked)
-- -----------------------------------------------------------------------------
create or replace function public.admin_reschedule_interview(
  p_interview_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_mode text, p_meeting_url text default null, p_location text default null,
  p_notes text default null, p_timezone text default 'UTC'
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_iv record;
  v_url text := case when p_mode = 'online' then trim(p_meeting_url) end;
  v_loc text := case when p_mode = 'in_person' then trim(p_location) end;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_message text;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  select i.id, i.application_id, i.status::text as status, i.scheduled_at, i.ends_at, i.timezone,
         i.interview_mode, i.meeting_url, i.location, i.notes,
         a.employee_id, j.title::text as title, j.company::text as company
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

  v_message := public.jl_reschedule_message(v_iv.title, v_iv.company,
    v_iv.scheduled_at, v_iv.ends_at, v_iv.timezone, v_iv.interview_mode, v_iv.meeting_url, v_iv.location, v_iv.notes,
    p_starts_at, p_ends_at, p_timezone, p_mode, v_url, v_loc, v_notes);
  if v_message is null then
    return;
  end if;

  perform public.jl_validate_interview(p_starts_at, p_ends_at, p_mode, p_meeting_url, p_location, p_timezone, p_interview_id, true);

  update public.interviews set
    scheduled_at = p_starts_at, ends_at = p_ends_at, interview_mode = p_mode,
    meeting_url = v_url, location = v_loc, notes = v_notes, timezone = p_timezone, updated_at = now()
  where id = p_interview_id;

  insert into public.application_events (application_id, actor_id, event_type, interview_id, note)
  values (v_iv.application_id, auth.uid(), 'interview_rescheduled', p_interview_id,
          'Rescheduled by an administrator. Previous time: ' || public.jl_format_time(v_iv.scheduled_at, v_iv.timezone));

  insert into public.notifications (user_id, type, message)
  values (v_iv.employee_id, 'interview_rescheduled', v_message);

  perform public.jl_admin_audit('interview_reschedule', 'interviews', p_interview_id::text,
    jsonb_build_object('before', jsonb_build_object('scheduled_at', v_iv.scheduled_at, 'mode', v_iv.interview_mode),
                       'after', jsonb_build_object('scheduled_at', p_starts_at, 'mode', p_mode),
                       'job', v_iv.title));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.recruiter_reschedule_interview(uuid, timestamptz, timestamptz, text, text, text, text, text, boolean)',
    'public.admin_reschedule_interview(uuid, timestamptz, timestamptz, text, text, text, text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Realtime for notifications (RLS still decides who receives which row)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
