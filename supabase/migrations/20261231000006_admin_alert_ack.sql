-- The failed-alert banner stays until an admin says it was handled (no more silent 30-day expiry),
-- and the admin alert address becomes a launch gate.
alter table public.support_notifications add column admin_ack_at timestamptz;

drop function if exists public.admin_failed_support_notifications();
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
     where n.status = 'failed' and n.admin_ack_at is null
     order by n.created_at desc
     limit 50;
end;
$$;
revoke all on function public.admin_failed_support_notifications() from public, anon, authenticated;
grant execute on function public.admin_failed_support_notifications() to authenticated;

-- "Handled": closes every failed alert shown so far. Admin with two-factor only. Written to the audit log with the count.
create or replace function public.admin_ack_failed_support_notifications()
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
  update public.support_notifications n set admin_ack_at = now() where n.status = 'failed' and n.admin_ack_at is null;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into public.audit_log (actor_id, teacher_id, action, details)
    values ((select auth.uid()), null, 'admin.failed_alerts.acknowledged', jsonb_build_object('count', v_n));
  end if;
  return v_n;
end;
$$;
revoke all on function public.admin_ack_failed_support_notifications() from public, anon, authenticated;
grant execute on function public.admin_ack_failed_support_notifications() to authenticated;

insert into public.launch_gates (id, title_he) values
  ('admin_alert_email', 'הגדרת ADMIN_ALERT_EMAIL בסביבת הייצור, ושליחת מייל התראה אמיתי אחד לבדיקה');
