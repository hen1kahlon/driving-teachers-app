-- When the teacher confirms an "unknown" post is live, they may add its link or id, so it can be found later.
drop function if exists public.resolve_unknown_post(uuid, uuid, text);
create or replace function public.resolve_unknown_post(p_teacher uuid, p_post uuid, p_outcome text, p_ref text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_new public.post_status; v_ref text := nullif(btrim(coalesce(p_ref, '')), '');
begin
  if p_outcome = 'published' then v_new := 'published';
  elsif p_outcome = 'not_published' then v_new := 'failed';
  else return jsonb_build_object('error', 'bad_outcome'); end if;
  if v_ref is not null and (p_outcome <> 'published' or char_length(v_ref) > 300) then
    return jsonb_build_object('error', 'bad_ref');
  end if;
  update public.video_posts p
     set status = v_new,
         error_code = case when p_outcome = 'published' then 'confirmed_by_teacher' else 'not_published_confirmed' end,
         external_post_id = coalesce(v_ref, p.external_post_id),
         published_at = case when p_outcome = 'published' then coalesce(p.published_at, now()) else p.published_at end
   where p.id = p_post and p.teacher_id = p_teacher and p.status = 'unknown';
  if not found then return jsonb_build_object('error', 'wrong_state'); end if;
  insert into public.audit_log (actor_id, teacher_id, action, details)
  values (p_teacher, p_teacher, 'post.unknown.resolved', jsonb_build_object('post_id', p_post, 'outcome', p_outcome, 'has_ref', v_ref is not null));
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.resolve_unknown_post(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.resolve_unknown_post(uuid, uuid, text, text) to service_role;
