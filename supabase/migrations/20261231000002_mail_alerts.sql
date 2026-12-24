-- Two more alerts that close the email circle:
--  1. When a support alert to a teacher fails for good, the admin sees it (banner on the admin page, plus one email to the admin address if one is configured).
--  2. When the email address of an account changes, the OLD address gets a notice (an attacker who changes the address should not be able to do it silently).

-- ---------------------------------------------------------------------------
-- 1. Admin alert on a final failure
-- ---------------------------------------------------------------------------
alter table public.support_notifications
  add column admin_alerted_at timestamptz,
  add column admin_alert_attempts smallint not null default 0 check (admin_alert_attempts between 0 and 5),
  add column admin_alert_next_at timestamptz not null default now();

-- Admin page: failed alerts of the last 30 days. Time, error code and a short id only. No teacher name, no address.
create or replace function public.admin_failed_support_notifications()
returns table (grant_id uuid, failed_since timestamptz, error_code text, attempts smallint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  return query
    select n.grant_id, n.created_at, n.error_code, n.attempts
      from public.support_notifications n
     where n.status = 'failed' and n.created_at > now() - interval '30 days'
     order by n.created_at desc
     limit 50;
end;
$$;
revoke all on function public.admin_failed_support_notifications() from public, anon, authenticated;
grant execute on function public.admin_failed_support_notifications() to authenticated;

-- Sender: takes one failed alert that the admin was not told about yet. Leased for 10 minutes, at most 5 attempts.
create or replace function public.claim_admin_alert()
returns table (grant_id uuid, failed_since timestamptz, error_code text, attempts smallint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_id uuid;
begin
  select n.grant_id into v_id from public.support_notifications n
   where n.status = 'failed' and n.admin_alerted_at is null and n.admin_alert_attempts < 5 and n.admin_alert_next_at <= now()
   order by n.created_at limit 1 for update skip locked;
  if v_id is null then return; end if;
  update public.support_notifications n
     set admin_alert_attempts = n.admin_alert_attempts + 1, admin_alert_next_at = now() + interval '10 minutes'
   where n.grant_id = v_id;
  return query select n.grant_id, n.created_at, n.error_code, n.admin_alert_attempts from public.support_notifications n where n.grant_id = v_id;
end;
$$;
revoke all on function public.claim_admin_alert() from public, anon, authenticated;
grant execute on function public.claim_admin_alert() to service_role;

-- ---------------------------------------------------------------------------
-- 2. Notice to the old address when the account address changes
-- ---------------------------------------------------------------------------
create table public.email_change_notices (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  old_email text, -- cleared as soon as the notice is sent or closed as failed
  new_email_hint text not null check (char_length(new_email_hint) <= 80), -- masked, never the full new address
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts smallint not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  changed_at timestamptz not null default now(),
  sent_at timestamptz,
  provider_message_id text check (provider_message_id is null or char_length(provider_message_id) <= 120),
  error_code text check (error_code is null or char_length(error_code) <= 60)
);
create index email_change_notices_due_idx on public.email_change_notices (next_attempt_at) where status in ('pending', 'sending');
alter table public.email_change_notices enable row level security;
revoke all on public.email_change_notices from anon, authenticated; -- server only

-- "a***@gmail.com"
create or replace function public.mask_email(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when position('@' in p_email) > 1
    then left(p_email, 1) || '***' || substr(p_email, position('@' in p_email))
    else '***' end;
$$;

-- Fires on any change of the address, whoever makes it (the teacher, the admin API, a support tool).
-- Only an address that was verified gets the notice: a typo address that never worked should not receive mail.
create or replace function public.queue_email_change_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email is not null and new.email is not null
     and lower(old.email) is distinct from lower(new.email)
     and old.email_confirmed_at is not null then
    insert into public.email_change_notices (teacher_id, old_email, new_email_hint)
    values (new.id, old.email, public.mask_email(new.email));
  end if;
  return new;
end;
$$;
revoke all on function public.queue_email_change_notice() from public, anon, authenticated;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.queue_email_change_notice();

-- Sender: one due notice, leased for 10 minutes. After 5 attempts it is closed as failed, the address is erased and the failure is logged.
create or replace function public.claim_email_change_notice()
returns table (id uuid, teacher_id uuid, old_email text, new_email_hint text, changed_at timestamptz, attempts smallint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_id uuid;
begin
  with dead as (
    update public.email_change_notices n
       set status = 'failed', old_email = null, error_code = coalesce(n.error_code, 'attempts_exhausted')
     where n.status in ('pending', 'sending') and n.attempts >= 5 and n.next_attempt_at <= now()
    returning n.id, n.teacher_id
  )
  insert into public.audit_log (actor_id, teacher_id, action, details)
  select null, d.teacher_id, 'account.email_change_notice.failed', jsonb_build_object('notice_id', d.id) from dead d;

  select n.id into v_id from public.email_change_notices n
   where n.status in ('pending', 'sending') and n.attempts < 5 and n.next_attempt_at <= now()
   order by n.changed_at limit 1 for update skip locked;
  if v_id is null then return; end if;
  update public.email_change_notices n set status = 'sending', attempts = n.attempts + 1, next_attempt_at = now() + interval '10 minutes' where n.id = v_id;
  return query
    select n.id, n.teacher_id, n.old_email, n.new_email_hint, n.changed_at, n.attempts from public.email_change_notices n where n.id = v_id;
end;
$$;
revoke all on function public.claim_email_change_notice() from public, anon, authenticated;
grant execute on function public.claim_email_change_notice() to service_role;
