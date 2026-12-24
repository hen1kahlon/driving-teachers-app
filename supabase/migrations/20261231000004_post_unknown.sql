-- A post that stalls while "publishing" may already be live on the network. It is no longer called "failed":
-- it becomes "unknown", is never re-sent, keeps its place in the monthly quota and blocks a second post of the same video to the same account,
-- until the teacher says what happened (it is up, or it is not).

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
   where not exists (select 1 from public.video_posts p where p.video_id = p_video and p.account_id = x and p.status in ('queued', 'publishing', 'unknown'));
  if v_new is null then return jsonb_build_object('ok', true, 'inserted', 0); end if;

  -- Cancelled and failed posts give their place back. An "unknown" post keeps its place: it may be live on the network.
  select count(*) into v_used from public.video_posts p
   where p.teacher_id = p_teacher and p.status not in ('cancelled', 'failed')
     and p.scheduled_at >= public.il_month_start(p_at) and p.scheduled_at < public.il_month_end(p_at);
  if v_used + cardinality(v_new) > v_limit then return jsonb_build_object('error', 'plan_limit_posts'); end if;

  insert into public.video_posts (teacher_id, video_id, account_id, caption, scheduled_at, consent_confirmed_at)
  select p_teacher, p_video, x, coalesce(p_caption, ''), p_at, now() from unnest(v_new) x;
  return jsonb_build_object('ok', true, 'inserted', cardinality(v_new));
end;
$$;


-- plpgsql, so the new value is only looked up when the function runs.
create or replace function public.close_stalled_posts()
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_n int;
begin
  with c as (
    update public.video_posts set status = 'unknown', error_code = 'stalled'
     where status = 'publishing' and claimed_at < now() - interval '30 minutes' returning 1
  ) select count(*)::int into v_n from c;
  return v_n;
end;
$$;

-- The teacher says what happened to an "unknown" post. Only the owner, only from "unknown", only once.
--   p_outcome = 'published'     : it is up on the network. It stays counted, as published.
--   p_outcome = 'not_published' : it is not there. It becomes failed, gives its place back and can be scheduled again.
create or replace function public.resolve_unknown_post(p_teacher uuid, p_post uuid, p_outcome text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_new public.post_status;
begin
  if p_outcome = 'published' then v_new := 'published';
  elsif p_outcome = 'not_published' then v_new := 'failed';
  else return jsonb_build_object('error', 'bad_outcome'); end if;
  update public.video_posts p
     set status = v_new, error_code = case when p_outcome = 'published' then 'confirmed_by_teacher' else 'not_published_confirmed' end
   where p.id = p_post and p.teacher_id = p_teacher and p.status = 'unknown';
  if not found then return jsonb_build_object('error', 'wrong_state'); end if;
  insert into public.audit_log (actor_id, teacher_id, action, details)
  values (p_teacher, p_teacher, 'post.unknown.resolved', jsonb_build_object('post_id', p_post, 'outcome', p_outcome));
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.schedule_posts(uuid, uuid, uuid[], text, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.close_stalled_posts() from public, anon, authenticated;
revoke all on function public.resolve_unknown_post(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.schedule_posts(uuid, uuid, uuid[], text, timestamptz, boolean) to service_role;
grant execute on function public.close_stalled_posts() to service_role;
grant execute on function public.resolve_unknown_post(uuid, uuid, text) to service_role;
