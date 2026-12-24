-- "Handled" closes only the failed alerts the admin was shown, so a failure that happens right after the page opened is not hidden.
drop function if exists public.admin_ack_failed_support_notifications();
create or replace function public.admin_ack_failed_support_notifications(p_grants uuid[])
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_n integer;
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  update public.support_notifications n set admin_ack_at = now()
   where n.status = 'failed' and n.admin_ack_at is null and n.grant_id = any (coalesce(p_grants, '{}'));
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into public.audit_log (actor_id, teacher_id, action, details)
    values ((select auth.uid()), null, 'admin.failed_alerts.acknowledged', jsonb_build_object('count', v_n));
  end if;
  return v_n;
end;
$$;
revoke all on function public.admin_ack_failed_support_notifications(uuid[]) from public, anon, authenticated;
grant execute on function public.admin_ack_failed_support_notifications(uuid[]) to authenticated;
