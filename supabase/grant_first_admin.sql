-- =============================================================================
-- Job Lagbe — grant the FIRST administrator
--
-- 1. Register a normal account on the website (applicant is fine) and verify
--    the email. Sign in once so the profile row exists.
-- 2. Replace the email below with that account's email.
-- 3. Supabase Dashboard → SQL Editor → paste → Run.
--
-- This only works from the SQL Editor (trusted). The website itself can never
-- turn an account into an admin unless an existing admin does it.
-- =============================================================================

-- Make sure a profile row exists (no-op if it already does).
insert into public.profiles (id, full_name, role)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', ''), 'admin'
from auth.users u
where lower(u.email) = lower('YOUR_ADMIN_EMAIL@example.com')
on conflict (id) do nothing;

-- Promote it.
update public.profiles p
set role = 'admin', is_suspended = false
from auth.users u
where u.id = p.id
  and lower(u.email) = lower('YOUR_ADMIN_EMAIL@example.com');

-- Check: should return one row with role = 'admin'.
select p.id, u.email, p.full_name, p.role, p.is_suspended
from public.profiles p
join auth.users u on u.id = p.id
where lower(u.email) = lower('YOUR_ADMIN_EMAIL@example.com');
