-- Package limits that cannot be beaten by requests that arrive together.
-- Every check and the write that follows it happen under one lock per teacher, inside the database.
-- These functions are for the server only: a signed-in teacher cannot call them.

-- Minutes are counted when they are claimed (just before the paid transcription), in seconds, by the Israeli month.
alter table public.videos
  add column claimed_seconds numeric(8,2) check (claimed_seconds is null or claimed_seconds > 0),
  add column claimed_at timestamptz,
  add column claim_refunded_at timestamptz,
  add column claim_attempts smallint not null default 0 check (claim_attempts between 0 and 3);

-- One live post per video and account: a retry after a network failure cannot double-book or double-count.
create unique index video_posts_one_live on public.video_posts (video_id, account_id) where status in ('queued', 'publishing');

create or replace function public.il_month_start(p_at timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select date_trunc('month', p_at at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem';
$$;
create or replace function public.il_month_end(p_at timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select (date_trunc('month', p_at at time zone 'Asia/Jerusalem') + interval '1 month') at time zone 'Asia/Jerusalem';
$$;

-- ---------------------------------------------------------------------------
-- Posts
-- ---------------------------------------------------------------------------
create or replace function public.schedule_posts(p_teacher uuid, p_video uuid, p_accounts uuid[], p_caption text, p_at timestamptz)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status text; v_limit int; v_used int; v_new uuid[];
begin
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

  -- Accounts that already have a live post for this video are not booked again.
  select array_agg(x) into v_new from unnest(v_new) x
   where not exists (select 1 from public.video_posts p where p.video_id = p_video and p.account_id = x and p.status in ('queued', 'publishing'));
  if v_new is null then return jsonb_build_object('ok', true, 'inserted', 0); end if;

  select count(*) into v_used from public.video_posts p
   where p.teacher_id = p_teacher and p.status <> 'cancelled'
     and p.scheduled_at >= public.il_month_start(p_at) and p.scheduled_at < public.il_month_end(p_at);
  if v_used + cardinality(v_new) > v_limit then return jsonb_build_object('error', 'plan_limit_posts'); end if;

  insert into public.video_posts (teacher_id, video_id, account_id, caption, scheduled_at)
  select p_teacher, p_video, x, coalesce(p_caption, ''), p_at from unnest(v_new) x;
  return jsonb_build_object('ok', true, 'inserted', cardinality(v_new));
end;
$$;

-- ---------------------------------------------------------------------------
-- Editing minutes
-- ---------------------------------------------------------------------------
create or replace function public.claim_video_minutes(p_video uuid, p_seconds numeric)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v record; v_status text; v_limit int; v_used numeric;
begin
  if p_seconds is null or p_seconds <= 0 or p_seconds > 7200 then return jsonb_build_object('error', 'bad_duration'); end if;
  select id, teacher_id, claimed_seconds, claim_refunded_at, claim_attempts into v from public.videos where id = p_video for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  perform pg_advisory_xact_lock(hashtextextended(v.teacher_id::text || ':minutes', 0));

  -- A second call for a video that is already claimed is a retry: nothing is taken twice.
  if v.claimed_seconds is not null and v.claim_refunded_at is null then return jsonb_build_object('ok', true, 'already', true); end if;
  if v.claim_attempts >= 3 then return jsonb_build_object('error', 'too_many_attempts'); end if;

  select s.status::text, pl.edit_minutes into v_status, v_limit
    from public.subscriptions s join public.plans pl on pl.id = s.plan_id where s.user_id = v.teacher_id;
  if not found or v_status = 'canceled' then return jsonb_build_object('error', 'plan_inactive'); end if;

  select coalesce(sum(x.claimed_seconds), 0) into v_used from public.videos x
   where x.teacher_id = v.teacher_id and x.id <> p_video and x.claim_refunded_at is null
     and x.claimed_at >= public.il_month_start(now()) and x.claimed_at < public.il_month_end(now());
  if v_used + p_seconds > v_limit * 60 then return jsonb_build_object('error', 'plan_limit_minutes'); end if;

  update public.videos set claimed_seconds = p_seconds, claimed_at = now(), claim_refunded_at = null,
         claim_attempts = claim_attempts + 1 where id = p_video;
  return jsonb_build_object('ok', true);
end;
$$;

-- Gives the minutes back when the failure was ours. Once per claim, and it is written to the teacher's log.
create or replace function public.refund_video_minutes(p_video uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_teacher uuid; v_seconds numeric;
begin
  update public.videos set claim_refunded_at = now()
   where id = p_video and claimed_seconds is not null and claim_refunded_at is null
  returning teacher_id, claimed_seconds into v_teacher, v_seconds;
  if not found then return false; end if;
  insert into public.audit_log (actor_id, teacher_id, action, details)
  values (null, v_teacher, 'video.minutes.refunded', jsonb_build_object('video_id', p_video, 'seconds', v_seconds, 'reason', 'our_error'));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Open uploads: a temporary cap per teacher, and cleaning up abandoned ones.
-- ---------------------------------------------------------------------------
create or replace function public.videos_open_upload_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_cap int; v_open int;
begin
  if new.status <> 'uploading' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.teacher_id::text || ':uploads', 0));
  select coalesce((select (value #>> '{}')::int from public.app_settings where key = 'open_uploads_cap'), 3) into v_cap;
  select count(*) into v_open from public.videos
   where teacher_id = new.teacher_id and status = 'uploading' and created_at > now() - interval '24 hours';
  if v_open >= v_cap then
    raise exception 'too many open uploads' using errcode = '53400';
  end if;
  return new;
end;
$$;
create trigger videos_open_upload_cap before insert on public.videos
  for each row execute function public.videos_open_upload_cap();

create or replace function public.purge_stale_uploads()
returns table (file_path text)
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.videos where status = 'uploading' and created_at < now() - interval '24 hours' returning videos.file_path;
$$;

revoke all on function public.schedule_posts(uuid, uuid, uuid[], text, timestamptz) from public, anon, authenticated;
revoke all on function public.claim_video_minutes(uuid, numeric) from public, anon, authenticated;
revoke all on function public.refund_video_minutes(uuid) from public, anon, authenticated;
revoke all on function public.purge_stale_uploads() from public, anon, authenticated;
grant execute on function public.schedule_posts(uuid, uuid, uuid[], text, timestamptz) to service_role;
grant execute on function public.claim_video_minutes(uuid, numeric) to service_role;
grant execute on function public.refund_video_minutes(uuid) to service_role;
grant execute on function public.purge_stale_uploads() to service_role;
