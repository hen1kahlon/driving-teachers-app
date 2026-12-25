-- Videos are not kept forever. After the last thing that happened to a video:
--   30 days: the original file goes (the edited one stays, but cannot be edited again).
--            A video that was never edited has nothing else, so it is finished here.
--   90 days: the edited file goes too, but never before a post that needs it, and at least 14 days after anything that happens to a post.
-- Only files are removed. The row stays with the status "expired", because the monthly minutes and the history of posts hang on it.
-- Receipts, invoices and income reports are never touched by this.
alter type public.video_status add value if not exists 'expired';

alter table public.videos
  add column raw_expires_at timestamptz,      -- the original goes at this moment; empty while it is being worked on
  add column raw_deleted_at timestamptz,      -- from here on the original cannot be used
  add column edited_expires_at timestamptz;

-- The dates are set here and nowhere else, so the date the teacher sees is the date that is used.
-- A day is a full day in Israel: "kept until the 24th" includes the 24th.
create or replace function public.videos_set_expiry()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_today timestamp := date_trunc('day', now() at time zone 'Asia/Jerusalem');
begin
  if tg_op = 'INSERT' then
    new.raw_deleted_at := null;
  elsif new.raw_deleted_at is distinct from old.raw_deleted_at
     or (new.status = old.status and new.transcript is not distinct from old.transcript) then
    return new; -- the clean-up itself, a new title, or a sign of life from the worker: the dates do not move
  end if;
  if new.status::text in ('transcript_ready', 'ready', 'approved', 'failed') then
    new.raw_expires_at := case when new.raw_deleted_at is null then (v_today + interval '31 days') at time zone 'Asia/Jerusalem' end;
    new.edited_expires_at := case when new.edited_path is not null then (v_today + interval '91 days') at time zone 'Asia/Jerusalem' end;
  else
    new.raw_expires_at := null;
    new.edited_expires_at := null;
  end if;
  return new;
end;
$$;
create trigger videos_set_expiry before insert or update on public.videos
  for each row execute function public.videos_set_expiry();

-- Videos that are already here get the full time from today.
update public.videos
   set raw_expires_at = (date_trunc('day', now() at time zone 'Asia/Jerusalem') + interval '31 days') at time zone 'Asia/Jerusalem',
       edited_expires_at = case when edited_path is not null then (date_trunc('day', now() at time zone 'Asia/Jerusalem') + interval '91 days') at time zone 'Asia/Jerusalem' end
 where status::text in ('transcript_ready', 'ready', 'approved', 'failed');

-- Files that wait to be removed from storage. A path leaves this list only after storage confirmed, so a failure is tried again
-- and no file is left behind without an owner. Server only.
create table public.video_file_deletions (
  path text primary key,
  created_at timestamptz not null default now()
);
alter table public.video_file_deletions enable row level security;
revoke all on public.video_file_deletions from public, anon, authenticated;
grant select, delete on public.video_file_deletions to service_role;

-- A post that is waiting, being sent or unclear needs the edited file.
create or replace function public.video_in_use(p_video uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.video_posts p
     where p.video_id = p_video and p.status::text in ('queued', 'publishing', 'unknown')
  );
$$;

-- A post can be planned for after the date of the video, and then be sent, fail or be cancelled. The date moves with it,
-- so the teacher always has a real date and the reminder a week before it, and nothing disappears the moment a post is cancelled.
create or replace function public.video_posts_keep_video()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_from timestamptz := greatest(now(), case when new.status::text in ('queued', 'publishing') then new.scheduled_at end);
  v_until timestamptz := (date_trunc('day', v_from at time zone 'Asia/Jerusalem') + interval '15 days') at time zone 'Asia/Jerusalem';
begin
  update public.videos set edited_expires_at = v_until where id = new.video_id and edited_expires_at < v_until;
  return null;
end;
$$;
create trigger video_posts_keep_video after insert or update of status, scheduled_at on public.video_posts
  for each row execute function public.video_posts_keep_video();

-- Marks the videos whose time has come and lists their files for removal, in one step. Returns how many videos changed.
create or replace function public.expire_videos(p_limit int default 200)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v record; v_all boolean; v_n int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('expire_videos', 0)) then return 0; end if;
  for v in
    select id, teacher_id, file_path, edited_path, raw_deleted_at, raw_expires_at, edited_expires_at
      from public.videos
     where (raw_expires_at <= now() and (edited_path is not null or not public.video_in_use(id)))
        or (edited_expires_at <= now() and not public.video_in_use(id))
     order by least(raw_expires_at, edited_expires_at), id
     limit p_limit
  loop
    -- The same lock as schedule_posts: a post cannot be scheduled between the check and the change.
    perform pg_advisory_xact_lock(hashtextextended(v.teacher_id::text || ':plan', 0));
    v_all := (v.edited_path is null or v.edited_expires_at <= now()) and not public.video_in_use(v.id);
    if not v_all and (v.edited_path is null or v.raw_expires_at is null or v.raw_expires_at > now()) then continue; end if;

    -- Every action of the teacher moves the dates, so the same dates mean that nothing happened since they were read.
    update public.videos
       set raw_deleted_at = coalesce(raw_deleted_at, now()),
           raw_expires_at = null,
           edited_expires_at = case when v_all then null else edited_expires_at end,
           edited_path = case when v_all then null else edited_path end,
           transcript = case when v_all then null else transcript end,
           error_code = null,
           -- A second edit that failed: the first one is still good, and it is all that is left.
           status = case when v_all then 'expired' when status::text = 'failed' then 'ready' else status::text end::public.video_status
     where id = v.id
       and raw_expires_at is not distinct from v.raw_expires_at
       and edited_expires_at is not distinct from v.edited_expires_at;
    if not found then continue; end if;

    insert into public.video_file_deletions (path)
    select x from unnest(array[case when v.raw_deleted_at is null then v.file_path end, case when v_all then v.edited_path end]) x
     where x is not null
    on conflict do nothing;
    insert into public.audit_log (actor_id, teacher_id, action, details)
    values (null, v.teacher_id, case when v_all then 'video.expired' else 'video.original.expired' end, jsonb_build_object('video_id', v.id));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.videos_set_expiry() from public, anon, authenticated;
revoke all on function public.video_posts_keep_video() from public, anon, authenticated;
revoke all on function public.video_in_use(uuid) from public, anon, authenticated;
revoke all on function public.expire_videos(int) from public, anon, authenticated;
grant execute on function public.expire_videos(int) to service_role;
