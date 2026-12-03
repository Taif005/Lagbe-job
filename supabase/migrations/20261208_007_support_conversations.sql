-- =============================================================================
-- Job Lagbe — Support conversations (Contact Us replies)
-- File: supabase/migrations/20261208_007_support_conversations.sql
--
-- REQUIRES: 001_admin_dashboard.sql (is_admin(), contact_messages.status,
--           admin_audit_log). Works with or without 002–006.
--
-- WHAT THIS DOES (additive; no message is deleted or rewritten except the
-- status rename noted below):
--   1. contact_messages gets user_id (owner when sent while signed in; NULL for
--      guests), updated_at, last_reply_at, last_reply_by.
--   2. Statuses become: new, in_progress, replied, resolved.
--      Existing 'read' rows are renamed to 'in_progress' (same meaning: an
--      admin has looked at it).
--   3. New table contact_message_replies keeps the full conversation; the
--      original message is never overwritten.
--   4. RLS: admins read/manage everything; a signed-in user reads ONLY
--      messages whose user_id is their own (guest messages have no owner, so
--      only admins can read them — guessing an id gives nothing).
--   5. All replies go through two functions that check permissions:
--        admin_reply_contact_message()  — admins only, sender_role 'admin'
--        user_reply_contact_message()   — owner only, sender_role 'user'
--      Nobody can insert a reply directly, so users cannot pose as admins.
--   6. Email notifications are prepared (email_status per admin reply) and
--      sent only by the optional support-reply-email Edge Function.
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
-- 1. New columns on contact_messages
-- -----------------------------------------------------------------------------
alter table public.contact_messages
  add column if not exists user_id uuid references public.profiles (id) on delete set null,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists last_reply_at timestamptz,
  add column if not exists last_reply_by text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contact_messages_last_reply_by_check'
                 and conrelid = 'public.contact_messages'::regclass) then
    alter table public.contact_messages add constraint contact_messages_last_reply_by_check
      check (last_reply_by is null or last_reply_by in ('admin', 'user'));
  end if;
end $$;

create index if not exists contact_messages_user_idx on public.contact_messages (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. Statuses: new, in_progress, replied, resolved
-- -----------------------------------------------------------------------------
alter table public.contact_messages drop constraint if exists contact_messages_status_check;
update public.contact_messages set status = 'in_progress' where status = 'read';
alter table public.contact_messages add constraint contact_messages_status_check
  check (status in ('new', 'in_progress', 'replied', 'resolved'));

-- -----------------------------------------------------------------------------
-- 3. Guards: who may insert / change messages
-- -----------------------------------------------------------------------------
-- On insert (contact form): the owner is ALWAYS the signed-in user (or NULL for
-- guests) — a user_id sent by the browser is ignored. Status fields start fresh.
create or replace function public.contact_messages_guard_insert()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_admin()
     and session_user not in ('postgres', 'supabase_admin')
     and current_user <> 'service_role' then
    new.user_id := auth.uid();
    new.status := 'new';
    new.read_at := null;
    new.resolved_at := null;
    new.last_reply_at := null;
    new.last_reply_by := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists contact_messages_guard_insert on public.contact_messages;
create trigger contact_messages_guard_insert
  before insert on public.contact_messages
  for each row execute function public.contact_messages_guard_insert();

-- On update: only admins, trusted server code, or the user-reply function
-- (which sets a transaction-local flag) may change a message. The original
-- name, email, subject, message and owner can never be changed by anyone
-- using the app.
create or replace function public.contact_messages_guard_update()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_trusted boolean := session_user in ('postgres', 'supabase_admin') or current_user = 'service_role';
  v_user_reply boolean := coalesce(current_setting('jl.support_user_reply', true), '') = 'on';
begin
  if not v_trusted then
    if not public.is_admin() and not v_user_reply then
      raise exception 'Only administrators can change support messages.' using errcode = '42501';
    end if;
    if new.name is distinct from old.name or new.email is distinct from old.email
       or new.subject is distinct from old.subject or new.message is distinct from old.message
       or new.user_id is distinct from old.user_id or new.created_at is distinct from old.created_at then
      raise exception 'The original message cannot be edited.' using errcode = '42501';
    end if;
  end if;
  if new.status = 'resolved' and old.status <> 'resolved' then
    new.resolved_at := now();
  elsif new.status <> 'resolved' then
    new.resolved_at := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists contact_messages_guard_update on public.contact_messages;
create trigger contact_messages_guard_update
  before update on public.contact_messages
  for each row execute function public.contact_messages_guard_update();

-- -----------------------------------------------------------------------------
-- 4. Replies (the conversation)
-- -----------------------------------------------------------------------------
create table if not exists public.contact_message_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.contact_messages (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  sender_role text not null check (sender_role in ('admin', 'user')),
  body text not null check (char_length(trim(body)) between 1 and 5000),
  -- Email notification state (admin replies only):
  --   not_applicable (user follow-ups), pending (not emailed yet),
  --   sending, sent, failed, not_configured
  email_status text not null default 'not_applicable'
    check (email_status in ('not_applicable', 'pending', 'sending', 'sent', 'failed', 'not_configured')),
  email_sent_at timestamptz,
  email_error text check (email_error is null or char_length(email_error) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists contact_message_replies_message_idx on public.contact_message_replies (message_id, created_at);

alter table public.contact_message_replies enable row level security;
revoke all on public.contact_message_replies from anon;
revoke insert, update, delete on public.contact_message_replies from authenticated;
grant select on public.contact_message_replies to authenticated;

-- Ownership helper (SECURITY DEFINER so policies don't recurse).
create or replace function public.owns_contact_message(p_message_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.contact_messages m
                 where m.id = p_message_id and m.user_id is not null and m.user_id = auth.uid());
$$;
revoke all on function public.owns_contact_message(uuid) from public, anon;
grant execute on function public.owns_contact_message(uuid) to authenticated;

drop policy if exists "contact_replies_admin_select" on public.contact_message_replies;
create policy "contact_replies_admin_select" on public.contact_message_replies
  for select to authenticated using (public.is_admin());

drop policy if exists "contact_replies_owner_select" on public.contact_message_replies;
create policy "contact_replies_owner_select" on public.contact_message_replies
  for select to authenticated using (public.owns_contact_message(message_id));

-- Signed-in users can read their OWN messages (guest messages have user_id NULL
-- and therefore never match).
drop policy if exists "contact_messages_select_own" on public.contact_messages;
create policy "contact_messages_select_own" on public.contact_messages
  for select to authenticated using (user_id is not null and user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 5. Notification type for support replies (only if a type CHECK exists)
-- -----------------------------------------------------------------------------
do $$
declare
  v_con record;
  v_found boolean := false;
  v_list text;
begin
  if to_regclass('public.notifications') is null then return; end if;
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
    from (select unnest(array['new_application', 'application_status', 'application_submitted',
                              'interview_scheduled', 'interview_rescheduled', 'interview_cancelled',
                              'support_reply']) as x
          union select distinct type::text from public.notifications where type is not null) s;
    execute format('alter table public.notifications add constraint notifications_type_check check (type in (%s))', v_list);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Reply functions
-- -----------------------------------------------------------------------------
create or replace function public.admin_reply_contact_message(p_message_id uuid, p_body text, p_resolve boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_msg record;
  v_body text := trim(coalesce(p_body, ''));
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 5000 then
    raise exception 'A reply must be between 1 and 5000 characters.' using errcode = '22023';
  end if;
  select id, user_id, subject into v_msg from public.contact_messages where id = p_message_id for update;
  if not found then
    raise exception 'Message not found.' using errcode = 'P0002';
  end if;

  insert into public.contact_message_replies (message_id, sender_id, sender_role, body, email_status)
  values (p_message_id, auth.uid(), 'admin', v_body, 'pending')
  returning id into v_id;

  update public.contact_messages set
    status = case when p_resolve then 'resolved' else 'replied' end,
    read_at = coalesce(read_at, now()),
    last_reply_at = now(),
    last_reply_by = 'admin'
  where id = p_message_id;

  -- In-app notification for registered users (guests are reached by email only).
  if v_msg.user_id is not null and to_regclass('public.notifications') is not null then
    insert into public.notifications (user_id, type, message)
    values (v_msg.user_id, 'support_reply',
            format('Job Lagbe support replied to your message “%s”.', coalesce(nullif(v_msg.subject, ''), 'Contact request')));
  end if;

  insert into public.admin_audit_log (admin_id, action, target_table, target_id, details)
  values (auth.uid(), 'support_reply', 'contact_messages', p_message_id::text,
          jsonb_build_object('reply_id', v_id, 'resolved', p_resolve, 'length', char_length(v_body)));
  return v_id;
end;
$$;

create or replace function public.user_reply_contact_message(p_message_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_body text := trim(coalesce(p_body, ''));
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 5000 then
    raise exception 'A message must be between 1 and 5000 characters.' using errcode = '22023';
  end if;
  -- Ownership check: the message must belong to the caller.
  perform 1 from public.contact_messages
  where id = p_message_id and user_id is not null and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Conversation not found.' using errcode = '42501';
  end if;

  insert into public.contact_message_replies (message_id, sender_id, sender_role, body, email_status)
  values (p_message_id, auth.uid(), 'user', v_body, 'not_applicable')
  returning id into v_id;

  -- A follow-up (including on a resolved conversation) puts it back in the admin queue.
  perform set_config('jl.support_user_reply', 'on', true);
  update public.contact_messages set status = 'new', last_reply_at = now(), last_reply_by = 'user'
  where id = p_message_id;
  perform set_config('jl.support_user_reply', 'off', true);
  return v_id;
end;
$$;

revoke all on function public.admin_reply_contact_message(uuid, text, boolean) from public, anon;
grant execute on function public.admin_reply_contact_message(uuid, text, boolean) to authenticated;
revoke all on function public.user_reply_contact_message(uuid, text) from public, anon;
grant execute on function public.user_reply_contact_message(uuid, text) to authenticated;

-- Status changes by admins are audited (deletions were already audited by 001).
drop trigger if exists audit_admin_change on public.contact_messages;
create trigger audit_admin_change
  after update or delete on public.contact_messages
  for each row execute function public.audit_admin_change();

commit;

notify pgrst, 'reload schema';
