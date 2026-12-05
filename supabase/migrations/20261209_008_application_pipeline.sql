-- =============================================================================
-- Job Lagbe — Shared application pipeline (Kanban / progress tracker / overview)
-- File: supabase/migrations/20261209_008_application_pipeline.sql
--
-- REQUIRES: migrations 001–004 (uses is_admin(), is_active_recruiter(),
--           jl_owned_application(), application_events, interviews).
--
-- WHAT THIS DOES (additive; no application rows are deleted or rewritten):
--   1. Adds the "Offer" stage. Database values ↔ pipeline stages:
--        submitted   = Applied
--        reviewed    = Screening
--        shortlisted = Shortlisted
--        interview   = Interview   (only when an interview exists)
--        offered     = Offer       (NEW)
--        hired       = Hired
--        rejected    = Rejected    (terminal, shown separately)
--      Any other status already present in your data stays allowed.
--   2. jl_status_transition_allowed(): the single list of permitted moves.
--   3. applications_guard: recruiters can only make permitted moves, even if
--      they bypass the dashboard and write to the table directly.
--   4. recruiter_set_application_status / admin_set_application_status accept
--      'offered'. Recruiters are limited to permitted moves; administrators
--      may override (audited). The interview stage still needs an interview.
--   5. Dashboard numbers include 'offered'.
--   6. admin_application_pipeline_summary(): admin-only totals by stage,
--      by job and recent stage changes (real data only).
--
-- Moving a card never sends email. It creates an in-app notification for the
-- applicant only (same as the existing status buttons).
--
-- Safe to run more than once.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Allowed statuses: previous list + 'offered' (+ any value already in use)
-- -----------------------------------------------------------------------------
do $$
declare
  v_con record;
  v_values text[] := array['submitted', 'reviewed', 'shortlisted', 'interview', 'offered', 'hired', 'rejected'];
  v_existing text[];
  v_list text;
begin
  select coalesce(array_agg(distinct status::text), '{}') into v_existing
  from public.applications where status is not null;

  for v_con in
    select c.conname from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.applications'::regclass and c.contype = 'c'
      and a.attname = 'status' and array_length(c.conkey, 1) = 1
  loop
    execute format('alter table public.applications drop constraint %I', v_con.conname);
  end loop;

  select string_agg(quote_literal(x), ', ' order by x) into v_list
  from (select unnest(v_values || v_existing) as x group by 1) s;
  execute format('alter table public.applications add constraint applications_status_check check (status in (%s))', v_list);
end $$;

-- -----------------------------------------------------------------------------
-- 2. Permitted moves (one source of truth; the frontend mirrors this list in
--    src/dashboard/status.tsx → PIPELINE_TRANSITIONS)
-- -----------------------------------------------------------------------------
create or replace function public.jl_status_transition_allowed(p_from text, p_to text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_from
    when 'submitted'   then p_to in ('reviewed', 'shortlisted', 'interview', 'rejected')
    when 'reviewed'    then p_to in ('submitted', 'shortlisted', 'interview', 'rejected')
    when 'shortlisted' then p_to in ('reviewed', 'interview', 'offered', 'hired', 'rejected')
    when 'interview'   then p_to in ('shortlisted', 'offered', 'hired', 'rejected')
    when 'offered'     then p_to in ('shortlisted', 'interview', 'hired', 'rejected')
    when 'hired'       then p_to in ('offered', 'reviewed')
    when 'rejected'    then p_to in ('reviewed')
    else p_to in ('submitted', 'reviewed')  -- legacy values can be brought back into the pipeline
  end;
$$;
revoke all on function public.jl_status_transition_allowed(text, text) from public, anon;
grant execute on function public.jl_status_transition_allowed(text, text) to authenticated;

-- The interview stage requires a real interview (scheduled or completed).
-- Answers only for the job's recruiter or an admin (false for everyone else).
create or replace function public.jl_application_has_interview(p_application_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (public.recruiter_owns_application(p_application_id) or public.is_admin())
     and exists (select 1 from public.interviews i
                 where i.application_id = p_application_id and i.status in ('scheduled', 'completed'));
$$;
revoke all on function public.jl_application_has_interview(uuid) from public, anon;
grant execute on function public.jl_application_has_interview(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Guard (replaces the 004 version; same trigger). Adds transition checks.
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
  if new.status is distinct from old.status then
    if not public.recruiter_owns_application(old.id) then
      raise exception 'Only the recruiter who owns this job can change the application status.' using errcode = '42501';
    end if;
    if not public.jl_status_transition_allowed(old.status::text, new.status::text) then
      raise exception 'An application cannot move from "%" to "%".', old.status, new.status using errcode = '22023';
    end if;
    if new.status = 'interview' and not public.jl_application_has_interview(old.id) then
      raise exception 'Schedule an interview to move this application to the interview stage.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4a. Recruiter: change status (same signature; now validates moves)
-- -----------------------------------------------------------------------------
create or replace function public.recruiter_set_application_status(p_application_id uuid, p_status text, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_app record;
  v_message text;
begin
  select * into v_app from public.jl_owned_application(p_application_id);

  if p_status not in ('submitted', 'reviewed', 'shortlisted', 'interview', 'offered', 'hired', 'rejected') then
    raise exception 'Invalid status.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_note, '')) > 1000 then
    raise exception 'Note is too long (max 1000 characters).' using errcode = '22023';
  end if;
  if v_app.status = p_status then
    return v_app.status; -- nothing to do (prevents duplicate history/notifications)
  end if;
  if not public.jl_status_transition_allowed(v_app.status, p_status) then
    raise exception 'An application cannot move from "%" to "%".', v_app.status, p_status using errcode = '22023';
  end if;
  if p_status = 'interview' and not public.jl_application_has_interview(p_application_id) then
    raise exception 'Schedule an interview to move this application to the interview stage.' using errcode = '22023';
  end if;

  update public.applications set status = p_status where id = p_application_id;  -- history trigger records it

  if nullif(trim(p_note), '') is not null then
    insert into public.application_events (application_id, actor_id, event_type, note)
    values (p_application_id, auth.uid(), 'note', trim(p_note));
  end if;

  v_message := case p_status
    when 'reviewed'    then format('Your application for “%s” at %s is being screened.', v_app.title, v_app.company)
    when 'shortlisted' then format('Good news! You have been shortlisted for “%s” at %s.', v_app.title, v_app.company)
    when 'offered'     then format('Great news! %s has moved your application for “%s” to the offer stage. Watch for details from the recruiter.', v_app.company, v_app.title)
    when 'hired'       then format('Congratulations! You have been selected for “%s” at %s.', v_app.title, v_app.company)
    when 'rejected'    then format('Thank you for applying to “%s” at %s. The recruiter has decided not to move forward with your application.', v_app.title, v_app.company)
    else null
  end;
  -- Moving backwards into screening does not notify (avoids confusing messages).
  if v_message is not null and not (p_status = 'reviewed' and v_app.status <> 'submitted') then
    insert into public.notifications (user_id, type, message)
    values (v_app.employee_id, 'application_status', v_message);
  end if;

  return p_status;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4b. Admin: override status (any stage except 'interview', which needs an
--     interview). Audited. Not limited by the transition list on purpose.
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
  if p_status not in ('submitted', 'reviewed', 'shortlisted', 'interview', 'offered', 'hired', 'rejected') then
    raise exception 'Invalid status.' using errcode = '22023';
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
  if p_status = 'interview' and not public.jl_application_has_interview(p_application_id) then
    raise exception 'The interview stage needs a scheduled or completed interview.' using errcode = '22023';
  end if;

  update public.applications set status = p_status where id = p_application_id;  -- history trigger records it

  insert into public.application_events (application_id, actor_id, event_type, note)
  values (p_application_id, auth.uid(), 'note',
          'Status changed by an administrator' || coalesce(': ' || nullif(trim(coalesce(p_note, '')), ''), '.'));

  v_message := case p_status
    when 'shortlisted' then format('Good news! You have been shortlisted for “%s” at %s.', v_app.title, v_app.company)
    when 'offered'     then format('Great news! Your application for “%s” at %s has moved to the offer stage.', v_app.title, v_app.company)
    when 'hired'       then format('Congratulations! You have been selected for “%s” at %s.', v_app.title, v_app.company)
    when 'rejected'    then format('Thank you for applying to “%s” at %s. The application will not move forward.', v_app.title, v_app.company)
    when 'reviewed'    then case when v_app.status = 'submitted' then format('Your application for “%s” at %s is being screened.', v_app.title, v_app.company) end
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
-- 5. Dashboard numbers include 'offered'
-- -----------------------------------------------------------------------------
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
      'offered',         (select count(*) from my_apps where status = 'offered'),
      'hired',           (select count(*) from my_apps where status = 'hired'),
      'rejected',        (select count(*) from my_apps where status = 'rejected'),
      'interviews_scheduled', (select count(*) from my_ivs where status = 'scheduled'),
      'interviews_upcoming',  (select count(*) from my_ivs where status = 'scheduled' and scheduled_at >= now()),
      'interviews_next_7d',   (select count(*) from my_ivs where status = 'scheduled' and scheduled_at >= now() and scheduled_at < now() + interval '7 days')
    )
  );
end;
$$;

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
      'offered',      (select count(*) from apps where status = 'offered'),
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

-- -----------------------------------------------------------------------------
-- 6. Admin recruitment overview (admin only, real data)
-- -----------------------------------------------------------------------------
create or replace function public.admin_application_pipeline_summary(p_job_limit int default 12, p_activity_limit int default 15)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total',    (select count(*) from public.applications),
    'last_7d',  (select count(*) from public.applications where applied_at >= now() - interval '7 days'),
    'last_30d', (select count(*) from public.applications where applied_at >= now() - interval '30 days'),
    'by_status', coalesce((select jsonb_object_agg(status, c) from (
                   select status::text as status, count(*) as c from public.applications group by 1) s), '{}'::jsonb),
    'by_job', coalesce((select jsonb_agg(row_to_json(t) order by t.total desc, t.title) from (
        select j.id, j.title::text as title, j.company::text as company, j.status::text as job_status,
               count(*) as total,
               (select jsonb_object_agg(x.status, x.c) from (
                  select a2.status::text as status, count(*) as c
                  from public.applications a2 where a2.job_id = j.id group by 1) x) as by_status
        from public.applications a join public.jobs j on j.id = a.job_id
        group by j.id, j.title, j.company, j.status
        order by count(*) desc, j.title
        limit greatest(1, least(coalesce(p_job_limit, 12), 50))) t), '[]'::jsonb),
    'jobs_with_applications', (select count(distinct job_id) from public.applications),
    'recent', coalesce((select jsonb_agg(row_to_json(r) order by r.created_at desc) from (
        select e.id, e.application_id, e.from_status, e.to_status, e.created_at,
               j.title::text as job_title, p.full_name::text as applicant_name, ap.full_name::text as actor_name
        from public.application_events e
        join public.applications a on a.id = e.application_id
        join public.jobs j on j.id = a.job_id
        left join public.profiles p on p.id = a.employee_id
        left join public.profiles ap on ap.id = e.actor_id
        where e.event_type in ('status_changed', 'submitted')
        order by e.created_at desc
        limit greatest(1, least(coalesce(p_activity_limit, 15), 50))) r), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_application_pipeline_summary(int, int) from public, anon;
grant execute on function public.admin_application_pipeline_summary(int, int) to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.recruiter_set_application_status(uuid, text, text)',
    'public.admin_set_application_status(uuid, text, text)',
    'public.recruiter_dashboard_stats()',
    'public.applicant_dashboard_stats()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

create index if not exists applications_job_status_idx on public.applications (job_id, status);
create index if not exists application_events_created_idx on public.application_events (created_at desc);

commit;

notify pgrst, 'reload schema';
