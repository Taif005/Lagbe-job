-- =============================================================================
-- Job Lagbe — Admin dashboard foundation
-- File: supabase/migrations/20261202_001_admin_dashboard.sql
--
-- WHAT THIS DOES (all changes are additive; nothing is dropped or deleted):
--   1. Adds account-suspension columns to public.profiles.
--   2. Adds public.is_admin() — the single trusted admin check used by RLS.
--   3. Blocks privilege escalation: only admins (or trusted server code) can
--      change profiles.role / suspension fields. Public sign-ups can never
--      create an 'admin' profile.
--   4. Adds read/resolved status to public.contact_messages.
--   5. Adds public.admin_audit_log + triggers that record admin changes.
--   6. Adds admin-only RLS policies (extra policies; existing ones untouched).
--   7. Adds admin-only Storage read access to the private 'resumes' bucket.
--   8. Adds admin-only RPC functions for statistics, reports, user emails and
--      safe job deletion.
--   9. Adds indexes used by admin filtering/sorting.
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → New query → paste this whole
-- file → Run. It is safe to run more than once.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Suspension columns on profiles
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_suspended boolean not null default false,
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_reason text;

-- -----------------------------------------------------------------------------
-- 2. Trusted admin check
--    SECURITY DEFINER so it can read profiles regardless of the caller's RLS,
--    but it only ever answers "is the *current JWT user* an active admin?".
-- -----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.is_suspended = false
  );
$$;

-- anon may execute it (it simply returns false) so triggers that run during
-- anonymous inserts, such as the public contact form, keep working.
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Privilege-escalation guard on profiles
--    "Trusted" = SQL Editor (session user postgres/supabase_admin) or the
--    service_role key (Edge Functions). Sign-up triggers run as
--    supabase_auth_admin and are therefore NOT trusted.
-- -----------------------------------------------------------------------------
create or replace function public.profiles_guard_privileged_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trusted boolean := session_user in ('postgres', 'supabase_admin')
                       or current_user = 'service_role';
begin
  if tg_op = 'INSERT' then
    if not v_trusted and not public.is_admin() then
      -- Nobody can self-register (or be auto-created) as an admin.
      if new.role = 'admin' then
        new.role := 'employee';
      end if;
      new.is_suspended := false;
      new.suspended_at := null;
      new.suspended_reason := null;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.role is distinct from old.role
     or new.is_suspended is distinct from old.is_suspended
     or new.suspended_at is distinct from old.suspended_at
     or new.suspended_reason is distinct from old.suspended_reason then

    if v_trusted then
      null; -- SQL Editor / service role may change anything
    elsif public.is_admin() then
      if new.id = auth.uid() then
        raise exception 'Administrators cannot change their own role or suspension status.'
          using errcode = '42501';
      end if;
    else
      raise exception 'Only administrators can change account roles or suspension status.'
        using errcode = '42501';
    end if;

    if new.role not in ('employee', 'recruiter', 'admin') then
      raise exception 'Invalid role: %', new.role using errcode = '23514';
    end if;

    -- Keep suspension timestamps consistent.
    if new.is_suspended and not old.is_suspended then
      new.suspended_at := coalesce(new.suspended_at, now());
    elsif not new.is_suspended then
      new.suspended_at := null;
      new.suspended_reason := null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_privileged_fields on public.profiles;
create trigger profiles_guard_privileged_fields
  before insert or update on public.profiles
  for each row execute function public.profiles_guard_privileged_fields();

-- -----------------------------------------------------------------------------
-- 4. Contact-message status
-- -----------------------------------------------------------------------------
alter table public.contact_messages
  add column if not exists status text not null default 'new',
  add column if not exists read_at timestamptz,
  add column if not exists resolved_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'contact_messages_status_check'
      and conrelid = 'public.contact_messages'::regclass
  ) then
    alter table public.contact_messages
      add constraint contact_messages_status_check
      check (status in ('new', 'read', 'resolved'));
  end if;
end $$;

-- Visitors submitting the contact form cannot pre-set the status fields.
create or replace function public.contact_messages_guard_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_admin()
     and session_user not in ('postgres', 'supabase_admin')
     and current_user <> 'service_role' then
    new.status := 'new';
    new.read_at := null;
    new.resolved_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists contact_messages_guard_insert on public.contact_messages;
create trigger contact_messages_guard_insert
  before insert on public.contact_messages
  for each row execute function public.contact_messages_guard_insert();

-- -----------------------------------------------------------------------------
-- 5. Admin audit log
--    Readable by admins only. Nobody can insert/update/delete through the API;
--    rows are written by SECURITY DEFINER triggers or the service role.
-- -----------------------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null check (char_length(action) between 1 and 40),
  target_table text not null check (char_length(target_table) between 1 and 60),
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_at_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_target_idx on public.admin_audit_log (target_table, target_id);

alter table public.admin_audit_log enable row level security;
revoke insert, update, delete on public.admin_audit_log from anon, authenticated;
grant select on public.admin_audit_log to authenticated;

drop policy if exists "admin_audit_log_admin_select" on public.admin_audit_log;
create policy "admin_audit_log_admin_select"
  on public.admin_audit_log for select to authenticated
  using (public.is_admin());

create or replace function public.audit_admin_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_target text := coalesce(v_new ->> 'id', v_old ->> 'id');
  v_tracked text[] := array['role', 'is_suspended', 'suspended_reason', 'status', 'title'];
  v_changed text[];
  v_details jsonb;
begin
  -- Only record actions performed by an admin through the API.
  if auth.uid() is null or not public.is_admin() then
    return null;
  end if;
  -- An admin editing their own profile is not an administrative action.
  if tg_table_name = 'profiles' and v_target = auth.uid()::text then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(e.key order by e.key), '{}')
      into v_changed
      from jsonb_each(v_new) as e
     where e.value is distinct from (v_old -> e.key)
       and e.key not in ('updated_at', 'read_at', 'resolved_at', 'suspended_at');

    if cardinality(v_changed) = 0 then
      return null;
    end if;

    v_details := jsonb_build_object(
      'changed', to_jsonb(v_changed),
      'before', (select coalesce(jsonb_object_agg(k, v_old -> k), '{}'::jsonb)
                   from unnest(v_changed) as k where k = any (v_tracked)),
      'after',  (select coalesce(jsonb_object_agg(k, v_new -> k), '{}'::jsonb)
                   from unnest(v_changed) as k where k = any (v_tracked))
    );
  else
    -- DELETE: keep a small snapshot, without long free-text fields.
    v_details := jsonb_build_object(
      'snapshot',
      v_old - 'description' - 'message' - 'experience' - 'education'
            - 'skills' - 'company_description'
    );
  end if;

  insert into public.admin_audit_log (admin_id, action, target_table, target_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name, v_target, v_details);

  return null;
end;
$$;

revoke all on function public.audit_admin_change() from public, anon, authenticated;

drop trigger if exists audit_admin_change on public.profiles;
create trigger audit_admin_change
  after update on public.profiles
  for each row execute function public.audit_admin_change();

drop trigger if exists audit_admin_change on public.jobs;
create trigger audit_admin_change
  after update or delete on public.jobs
  for each row execute function public.audit_admin_change();

drop trigger if exists audit_admin_change on public.contact_messages;
-- Only deletions are audited for messages (read/resolved changes are routine).
create trigger audit_admin_change
  after delete on public.contact_messages
  for each row execute function public.audit_admin_change();

-- -----------------------------------------------------------------------------
-- 6. Admin RLS policies (added alongside your existing policies)
--    Permissive policies are OR-ed, so applicant/recruiter rules are unchanged.
-- -----------------------------------------------------------------------------
drop policy if exists "admin_profiles_select" on public.profiles;
create policy "admin_profiles_select" on public.profiles
  for select to authenticated using (public.is_admin());

drop policy if exists "admin_profiles_update" on public.profiles;
create policy "admin_profiles_update" on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin_jobs_select" on public.jobs;
create policy "admin_jobs_select" on public.jobs
  for select to authenticated using (public.is_admin());

drop policy if exists "admin_jobs_update" on public.jobs;
create policy "admin_jobs_update" on public.jobs
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
-- Note: there is intentionally NO admin delete policy on jobs. Admins delete
-- jobs only through public.admin_delete_job(), which refuses when applications exist.

drop policy if exists "admin_applications_select" on public.applications;
create policy "admin_applications_select" on public.applications
  for select to authenticated using (public.is_admin());

drop policy if exists "admin_resumes_select" on public.resumes;
create policy "admin_resumes_select" on public.resumes
  for select to authenticated using (public.is_admin());

drop policy if exists "admin_saved_jobs_select" on public.saved_jobs;
create policy "admin_saved_jobs_select" on public.saved_jobs
  for select to authenticated using (public.is_admin());

drop policy if exists "admin_contact_messages_select" on public.contact_messages;
create policy "admin_contact_messages_select" on public.contact_messages
  for select to authenticated using (public.is_admin());

drop policy if exists "admin_contact_messages_update" on public.contact_messages;
create policy "admin_contact_messages_update" on public.contact_messages
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin_contact_messages_delete" on public.contact_messages;
create policy "admin_contact_messages_delete" on public.contact_messages
  for delete to authenticated using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 7. Storage: admins may READ files in the private 'resumes' bucket
--    (needed to create short-lived signed URLs). The bucket stays private.
-- -----------------------------------------------------------------------------
drop policy if exists "admin_read_resume_files" on storage.objects;
create policy "admin_read_resume_files" on storage.objects
  for select to authenticated
  using (bucket_id = 'resumes' and public.is_admin());

-- -----------------------------------------------------------------------------
-- 8. Admin RPC functions
-- -----------------------------------------------------------------------------

-- 8a. Overview totals (one round trip instead of a dozen)
create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    'messages_new',     (select count(*) from public.contact_messages where status = 'new')
  );
end;
$$;

-- 8b. Daily activity series (UTC days, max 366 days)
create or replace function public.admin_activity_series(p_from date, p_to date)
returns table (day date, users bigint, jobs bigint, applications bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  if p_to - p_from > 366 then
    raise exception 'Date range cannot exceed 366 days.' using errcode = '22023';
  end if;

  return query
  with days as (
    select generate_series(p_from, p_to, interval '1 day')::date as d
  ),
  u as (
    select (p.created_at at time zone 'utc')::date as d, count(*) as c
    from public.profiles p
    where p.created_at >= p_from::timestamp at time zone 'utc'
      and p.created_at <  (p_to + 1)::timestamp at time zone 'utc'
    group by 1
  ),
  j as (
    select (x.created_at at time zone 'utc')::date as d, count(*) as c
    from public.jobs x
    where x.created_at >= p_from::timestamp at time zone 'utc'
      and x.created_at <  (p_to + 1)::timestamp at time zone 'utc'
    group by 1
  ),
  a as (
    select (x.applied_at at time zone 'utc')::date as d, count(*) as c
    from public.applications x
    where x.applied_at >= p_from::timestamp at time zone 'utc'
      and x.applied_at <  (p_to + 1)::timestamp at time zone 'utc'
    group by 1
  )
  select days.d, coalesce(u.c, 0), coalesce(j.c, 0), coalesce(a.c, 0)
  from days
  left join u on u.d = days.d
  left join j on j.d = days.d
  left join a on a.d = days.d
  order by days.d;
end;
$$;

-- 8c. Breakdown totals for a date range (UTC)
create or replace function public.admin_report_summary(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := p_from::timestamp at time zone 'utc';
  v_end   timestamptz := (p_to + 1)::timestamp at time zone 'utc';
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'users_by_role', coalesce((
      select jsonb_object_agg(role, c) from (
        select coalesce(role, 'unknown') as role, count(*) as c
        from public.profiles where created_at >= v_start and created_at < v_end
        group by 1) s), '{}'::jsonb),
    'jobs_by_status', coalesce((
      select jsonb_object_agg(status, c) from (
        select coalesce(status, 'unknown') as status, count(*) as c
        from public.jobs where created_at >= v_start and created_at < v_end
        group by 1) s), '{}'::jsonb),
    'applications_by_status', coalesce((
      select jsonb_object_agg(status, c) from (
        select coalesce(status, 'unknown') as status, count(*) as c
        from public.applications where applied_at >= v_start and applied_at < v_end
        group by 1) s), '{}'::jsonb),
    'active_applicants', (
      select count(distinct employee_id) from public.applications
      where applied_at >= v_start and applied_at < v_end),
    'jobs_receiving_applications', (
      select count(distinct job_id) from public.applications
      where applied_at >= v_start and applied_at < v_end)
  );
end;
$$;

-- 8d. Jobs with the most applications in a range
create or replace function public.admin_top_jobs(p_from date, p_to date, p_limit int default 10)
returns table (job_id uuid, title text, company text, status text, applications bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;

  return query
  select j.id, j.title::text, j.company::text, j.status::text, count(a.id)
  from public.applications a
  join public.jobs j on j.id = a.job_id
  where a.applied_at >= p_from::timestamp at time zone 'utc'
    and a.applied_at <  (p_to + 1)::timestamp at time zone 'utc'
  group by j.id, j.title, j.company, j.status
  order by count(a.id) desc, j.title
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
end;
$$;

-- 8e. Recruiters with the most job postings in a range
create or replace function public.admin_top_recruiters(p_from date, p_to date, p_limit int default 10)
returns table (recruiter_id uuid, full_name text, company_name text, jobs bigint, active_jobs bigint, applications bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;

  return query
  select p.id, p.full_name::text, p.company_name::text,
         count(distinct j.id),
         count(distinct j.id) filter (where j.status = 'active'),
         count(a.id)
  from public.jobs j
  join public.profiles p on p.id = j.recruiter_id
  left join public.applications a on a.job_id = j.id
  where j.created_at >= p_from::timestamp at time zone 'utc'
    and j.created_at <  (p_to + 1)::timestamp at time zone 'utc'
  group by p.id, p.full_name, p.company_name
  order by count(distinct j.id) desc, count(a.id) desc
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
end;
$$;

-- 8f. Distinct application statuses actually present in the data
create or replace function public.admin_application_statuses()
returns setof text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  return query
    select distinct a.status::text from public.applications a
    where a.status is not null order by 1;
end;
$$;

-- 8g. Emails / sign-in info from auth.users for a page of users (max 200 ids)
create or replace function public.admin_get_user_emails(p_ids uuid[])
returns table (id uuid, email text, last_sign_in_at timestamptz, email_confirmed_at timestamptz, banned_until timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) > 200 then
    raise exception 'Too many ids (max 200).' using errcode = '22023';
  end if;

  return query
  select u.id, u.email::text, u.last_sign_in_at, u.email_confirmed_at, u.banned_until
  from auth.users u
  where u.id = any (p_ids);
end;
$$;

-- 8h. Safe job deletion: refuses when applications exist (close the job instead).
--     Removes only the job's saved-job bookmarks, then the job. Returns the
--     number of bookmarks removed.
create or replace function public.admin_delete_job(p_job_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_apps bigint;
  v_saved integer;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.jobs where id = p_job_id) then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;

  select count(*) into v_apps from public.applications where job_id = p_job_id;
  if v_apps > 0 then
    raise exception 'This job has % application(s). Close the job instead so application history is preserved.', v_apps
      using errcode = 'P0001';
  end if;

  delete from public.saved_jobs where job_id = p_job_id;
  get diagnostics v_saved = row_count;

  delete from public.jobs where id = p_job_id;
  return v_saved;
end;
$$;

-- Lock down every admin function: no anonymous access.
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_dashboard_stats()',
    'public.admin_activity_series(date, date)',
    'public.admin_report_summary(date, date)',
    'public.admin_top_jobs(date, date, int)',
    'public.admin_top_recruiters(date, date, int)',
    'public.admin_application_statuses()',
    'public.admin_get_user_emails(uuid[])',
    'public.admin_delete_job(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 9. Indexes for admin filtering / sorting
-- -----------------------------------------------------------------------------
create index if not exists profiles_role_created_at_idx on public.profiles (role, created_at desc);
create index if not exists profiles_created_at_idx on public.profiles (created_at desc);
create index if not exists jobs_status_created_at_idx on public.jobs (status, created_at desc);
create index if not exists jobs_recruiter_id_idx on public.jobs (recruiter_id);
create index if not exists applications_job_id_idx on public.applications (job_id);
create index if not exists applications_employee_id_idx on public.applications (employee_id);
create index if not exists applications_resume_id_idx on public.applications (resume_id);
create index if not exists applications_applied_at_idx on public.applications (applied_at desc);
create index if not exists resumes_employee_id_idx on public.resumes (employee_id);
create index if not exists contact_messages_status_created_at_idx on public.contact_messages (status, created_at desc);

commit;

-- Ask PostgREST to pick up the new columns and functions immediately.
notify pgrst, 'reload schema';
