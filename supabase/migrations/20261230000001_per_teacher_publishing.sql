-- Publishing, one teacher at a time.
-- Disconnecting goes through the server (cancels waiting posts, destroys the token, keeps the history).
-- A post that stalls while "publishing" is closed as failed and never re-sent (no double posting).
-- A video with people in it needs a consent confirmation from the teacher before it is scheduled.

alter table public.social_accounts drop constraint social_accounts_status_check;
alter table public.social_accounts add constraint social_accounts_status_check check (status in ('active', 'needs_reconnect', 'disconnected'));

alter table public.video_posts
  add column consent_confirmed_at timestamptz,
  add column claimed_at timestamptz;

-- The browser can no longer delete an account directly: disconnecting is a server action.
revoke delete on public.social_accounts from authenticated;
drop policy "teacher disconnects own social accounts" on public.social_accounts;

drop function public.schedule_posts(uuid, uuid, uuid[], text, timestamptz);
create or replace function public.schedule_posts(p_teacher uuid, p_video uuid, p_accounts uuid[], p_caption text, p_at timestamptz, p_consent boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status text; v_limit int; v_used int; v_new uuid[];
begin
  if p_consent is not true then return jsonb_build_object('error', 'consent_required'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_teacher::text || ':plan', 0));

  select s.status::text, pl.posts into v_status, v_limit
    from public.subscriptions s join public.plans pl on pl.id = s.plan_id where s.user_id = p_teacher;
  if not found or v_status = 'canceled' then return jsonb_build_object('error', 'plan_inactive'); end if;

  select v.status::text into v_status from public.videos v where v.id = p_video and v.teacher_id = p_teacher;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_status <> 'approved' then return jsonb_build_object('error', 'not_approved'); end if;

  select array_agg(a.id) into v_new from public.social_accounts a
   where a.id = any (p_accounts) and a.teacher_id = p_teacher and a.status = 'active';
  if v_new is null then return jsonb_build_object('error', 'no_accounts'); end if;

  select array_agg(x) into v_new from unnest(v_new) x
   where not exists (select 1 from public.video_posts p where p.video_id = p_video and p.account_id = x and p.status in ('queued', 'publishing'));
  if v_new is null then return jsonb_build_object('ok', true, 'inserted', 0); end if;

  -- Cancelled and failed posts give their place back.
  select count(*) into v_used from public.video_posts p
   where p.teacher_id = p_teacher and p.status not in ('cancelled', 'failed')
     and p.scheduled_at >= public.il_month_start(p_at) and p.scheduled_at < public.il_month_end(p_at);
  if v_used + cardinality(v_new) > v_limit then return jsonb_build_object('error', 'plan_limit_posts'); end if;

  insert into public.video_posts (teacher_id, video_id, account_id, caption, scheduled_at, consent_confirmed_at)
  select p_teacher, p_video, x, coalesce(p_caption, ''), p_at, now() from unnest(v_new) x;
  return jsonb_build_object('ok', true, 'inserted', cardinality(v_new));
end;
$$;

create or replace function public.disconnect_social_account(p_teacher uuid, p_account uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_cancelled int;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_teacher::text || ':plan', 0));
  update public.social_accounts set status = 'disconnected', access_token_enc = 'v1:revoked', refresh_token_enc = null, expires_at = null
   where id = p_account and teacher_id = p_teacher and status <> 'disconnected';
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  update public.video_posts set status = 'cancelled' where account_id = p_account and teacher_id = p_teacher and status = 'queued';
  get diagnostics v_cancelled = row_count;
  insert into public.audit_log (actor_id, teacher_id, action, details)
  values (p_teacher, p_teacher, 'social.disconnected', jsonb_build_object('account_id', p_account, 'cancelled_posts', v_cancelled));
  return jsonb_build_object('ok', true, 'cancelled', v_cancelled);
end;
$$;

-- A post stuck in "publishing" for 30 minutes is closed as failed. It is not retried: the network may already have it.
create or replace function public.close_stalled_posts()
returns int
language sql
volatile
security definer
set search_path = ''
as $$
  with c as (
    update public.video_posts set status = 'failed', error_code = 'stalled'
     where status = 'publishing' and claimed_at < now() - interval '30 minutes' returning 1
  ) select count(*)::int from c;
$$;

revoke all on function public.schedule_posts(uuid, uuid, uuid[], text, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.disconnect_social_account(uuid, uuid) from public, anon, authenticated;
revoke all on function public.close_stalled_posts() from public, anon, authenticated;
grant execute on function public.schedule_posts(uuid, uuid, uuid[], text, timestamptz, boolean) to service_role;
grant execute on function public.disconnect_social_account(uuid, uuid) to service_role;
grant execute on function public.close_stalled_posts() to service_role;
