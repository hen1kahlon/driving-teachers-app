-- Admin dashboard: one function, counts and statuses only. No names, no emails, no content of any teacher.
-- Admin with a two-factor session only.
create or replace function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ms timestamptz := public.il_month_start(now());
  v_me timestamptz := public.il_month_end(now());
  r jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;

  with teachers as (
    select u.id, u.created_at, u.last_sign_in_at, sub.status::text as sub_status, sub.trial_ends_at, sub.plan_id,
           (ur.suspended_at is not null) as suspended
      from auth.users u
      join public.user_roles ur on ur.user_id = u.id and ur.role = 'teacher'
      left join public.subscriptions sub on sub.user_id = u.id
  ),
  mins as (
    select v.teacher_id, sum(v.claimed_seconds) as secs
      from public.videos v
     where v.claimed_at >= v_ms and v.claimed_at < v_me and v.claim_refunded_at is null
     group by v.teacher_id
  ),
  posts as (
    select p.teacher_id, count(*) as n
      from public.video_posts p
     where p.status <> 'cancelled' and p.scheduled_at >= v_ms and p.scheduled_at < v_me
     group by p.teacher_id
  ),
  near as (
    select t.id
      from teachers t
      join public.plans pl on pl.id = t.plan_id
      left join mins m on m.teacher_id = t.id
      left join posts po on po.teacher_id = t.id
     where (pl.edit_minutes > 0 and coalesce(m.secs, 0) >= 0.8 * pl.edit_minutes * 60)
        or (pl.posts > 0 and coalesce(po.n, 0) >= 0.8 * pl.posts)
  )
  select jsonb_build_object(
    'attention', jsonb_build_object(
      'gates_open', (select coalesce(jsonb_agg(g.title_he order by g.id), '[]'::jsonb) from public.launch_gates g where not g.done),
      'failed_alerts', (select count(*) from public.support_notifications n where n.status = 'failed' and n.admin_ack_at is null),
      'email_notices_failed', (select count(*) from public.email_change_notices n where n.status = 'failed' and n.changed_at > now() - interval '30 days'),
      'posts_unknown', (select count(*) from public.video_posts p where p.status::text = 'unknown'),
      'uploads_stuck', (select count(*) from public.videos v where v.status::text = 'uploading' and v.created_at < now() - interval '24 hours'),
      'support_open', (select count(*) from public.support_grants g where g.revoked_at is null and g.access_expires_at > now() and g.redeemed_by is not null),
      'near_quota', (select count(*) from near)
    ),
    'health', jsonb_build_object(
      'posts_failed_24h', (select count(*) from public.video_posts p where p.status::text = 'failed' and p.scheduled_at > now() - interval '24 hours'),
      'posts_failed_7d', (select count(*) from public.video_posts p where p.status::text = 'failed' and p.scheduled_at > now() - interval '7 days'),
      'videos_failed_24h', (select count(*) from public.videos v where v.status::text = 'failed' and v.created_at > now() - interval '24 hours'),
      'videos_failed_7d', (select count(*) from public.videos v where v.status::text = 'failed' and v.created_at > now() - interval '7 days'),
      'ocr_unreadable_7d', (select count(*) from public.expense_pages e where e.status::text = 'unreadable' and e.created_at > now() - interval '7 days'),
      'mail_queue_pending', (select count(*) from public.support_notifications n where n.status in ('pending', 'sending'))
                          + (select count(*) from public.email_change_notices n where n.status in ('pending', 'sending'))
    ),
    'teachers', jsonb_build_object(
      'total', (select count(*) from teachers),
      'trial', (select count(*) from teachers where sub_status = 'trial'),
      'active', (select count(*) from teachers where sub_status = 'active'),
      'canceled', (select count(*) from teachers where sub_status = 'canceled'),
      'suspended', (select count(*) from teachers where suspended),
      'new_this_month', (select count(*) from teachers where created_at >= v_ms and created_at < v_me),
      'signed_in_7d', (select count(*) from teachers where last_sign_in_at > now() - interval '7 days'),
      'trials_ending_7d', (select count(*) from teachers where sub_status = 'trial' and trial_ends_at between now() and now() + interval '7 days')
    ),
    'usage', jsonb_build_object(
      'edit_minutes', (select round(coalesce(sum(m.secs), 0) / 60.0, 1) from mins m),
      'posts_scheduled', (select coalesce(sum(n), 0) from posts),
      'ocr_pages', (select coalesce(sum(o.pages), 0) from public.ocr_usage o where o.month = (v_ms at time zone 'Asia/Jerusalem')::date)
    )
  ) into r;
  return r;
end;
$$;
revoke all on function public.admin_dashboard() from public, anon, authenticated;
grant execute on function public.admin_dashboard() to authenticated;
