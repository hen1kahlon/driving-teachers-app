-- An email to the teacher whenever support enters their account.
-- The row is created in the same step that redeems the code, so a crash between "access given" and "email sent" cannot lose the alert.
-- A separate sender works the queue with a lease and a limited number of attempts.

create table public.support_notifications (
  grant_id uuid primary key references public.support_grants (id) on delete cascade,
  teacher_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts smallint not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  provider_message_id text check (provider_message_id is null or char_length(provider_message_id) <= 120),
  error_code text check (error_code is null or char_length(error_code) <= 60),
  created_at timestamptz not null default now()
);
create index support_notifications_due_idx on public.support_notifications (next_attempt_at) where status in ('pending', 'sending');
alter table public.support_notifications enable row level security;
revoke all on public.support_notifications from anon, authenticated; -- server only

create or replace function public.redeem_support_grant(p_hash text, p_admin uuid)
returns table (grant_id uuid, teacher_id uuid, scopes text[], access_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
    with g as (
      update public.support_grants g
         set redeemed_at = now(),
             redeemed_by = p_admin,
             access_expires_at = now() + make_interval(mins => g.duration_minutes)
       where g.code_hash = p_hash
         and g.redeemed_at is null
         and g.revoked_at is null
         and g.code_expires_at > now()
      returning g.id, g.teacher_id, g.scopes, g.access_expires_at
    ), n as (
      insert into public.support_notifications (grant_id, teacher_id) select g.id, g.teacher_id from g
      on conflict (grant_id) do nothing returning 1
    )
    select g.id, g.teacher_id, g.scopes, g.access_expires_at from g;
end;
$$;

-- Takes one due email for sending. The row is leased for 10 minutes: if the sender dies, it is picked up again.
-- After 5 attempts it is closed as failed and written to the log, so it is seen even if the teacher never opens the app.
create or replace function public.claim_support_notification()
returns table (grant_id uuid, teacher_id uuid, scopes text[], redeemed_at timestamptz, access_expires_at timestamptz, attempts smallint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_id uuid;
begin
  with dead as (
    update public.support_notifications n set status = 'failed', error_code = coalesce(n.error_code, 'attempts_exhausted')
     where n.status in ('pending', 'sending') and n.attempts >= 5 and n.next_attempt_at <= now()
    returning n.grant_id, n.teacher_id
  )
  insert into public.audit_log (actor_id, teacher_id, action, details)
  select null, d.teacher_id, 'support.notify.failed', jsonb_build_object('grant_id', d.grant_id) from dead d;

  select n.grant_id into v_id from public.support_notifications n
   where n.status in ('pending', 'sending') and n.attempts < 5 and n.next_attempt_at <= now()
   order by n.created_at limit 1 for update skip locked;
  if v_id is null then return; end if;
  update public.support_notifications n set status = 'sending', attempts = n.attempts + 1, next_attempt_at = now() + interval '10 minutes' where n.grant_id = v_id;
  return query
    select n.grant_id, n.teacher_id, g.scopes, g.redeemed_at, g.access_expires_at, n.attempts
      from public.support_notifications n join public.support_grants g on g.id = n.grant_id where n.grant_id = v_id;
end;
$$;

revoke all on function public.claim_support_notification() from public, anon, authenticated;
grant execute on function public.claim_support_notification() to service_role;
