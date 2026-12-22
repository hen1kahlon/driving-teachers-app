-- Stage 1ו, part 2: account management for the admin.
-- Suspend or reactivate a teacher, change subscription status or trial end,
-- change the general parameters (name, price, trial days, default report period).
-- Every function needs an admin with a two-factor session and writes to the audit log.
-- None of them reads teacher content.

alter table public.user_roles add column suspended_at timestamptz;

create or replace function public.admin_teacher_status()
returns table (user_id uuid, suspended boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  return query select r.user_id, r.suspended_at is not null from public.user_roles r where r.role = 'teacher';
end;
$$;
revoke all on function public.admin_teacher_status() from public;
grant execute on function public.admin_teacher_status() to authenticated;

create or replace function public.admin_set_suspended(p_user uuid, p_suspended boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  -- Only teacher accounts can be suspended, never an admin.
  update public.user_roles
     set suspended_at = case when p_suspended then coalesce(suspended_at, now()) else null end
   where user_id = p_user and role = 'teacher';
  if not found then
    raise exception 'teacher not found' using errcode = '22023';
  end if;
  insert into public.audit_log (actor_id, teacher_id, action)
    values (auth.uid(), p_user, case when p_suspended then 'admin.account.suspended' else 'admin.account.reactivated' end);
end;
$$;
revoke all on function public.admin_set_suspended(uuid, boolean) from public;
grant execute on function public.admin_set_suspended(uuid, boolean) to authenticated;

create or replace function public.admin_set_subscription(p_user uuid, p_status public.subscription_status, p_trial_ends timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  update public.subscriptions
     set status = p_status,
         trial_ends_at = coalesce(p_trial_ends, trial_ends_at),
         canceled_at = case when p_status = 'canceled' then coalesce(canceled_at, now()) else null end
   where user_id = p_user;
  if not found then
    raise exception 'subscription not found' using errcode = '22023';
  end if;
  insert into public.audit_log (actor_id, teacher_id, action, details)
    values (auth.uid(), p_user, 'admin.subscription.changed', jsonb_build_object('status', p_status));
end;
$$;
revoke all on function public.admin_set_subscription(uuid, public.subscription_status, timestamptz) from public;
grant execute on function public.admin_set_subscription(uuid, public.subscription_status, timestamptz) to authenticated;

-- Only these four display settings can be changed here. Secrets and the test
-- allowlist are not reachable through this function.
create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  if p_key = 'app_name' then
    if jsonb_typeof(p_value) <> 'string' or char_length(btrim(p_value #>> '{}')) not between 1 and 60 then
      raise exception 'invalid app name' using errcode = '22023';
    end if;
  elsif p_key = 'monthly_price' then
    if p_value <> 'null'::jsonb and (jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric < 0 or (p_value #>> '{}')::numeric > 10000) then
      raise exception 'invalid price' using errcode = '22023';
    end if;
  elsif p_key = 'trial_days' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not between 0 and 365 or (p_value #>> '{}')::numeric <> trunc((p_value #>> '{}')::numeric) then
      raise exception 'invalid trial days' using errcode = '22023';
    end if;
  elsif p_key = 'default_report_period_months' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not between 1 and 12 or (p_value #>> '{}')::numeric <> trunc((p_value #>> '{}')::numeric) then
      raise exception 'invalid period' using errcode = '22023';
    end if;
  else
    raise exception 'setting not allowed' using errcode = '42501';
  end if;
  update public.app_settings set value = p_value, updated_at = now() where key = p_key;
  insert into public.audit_log (actor_id, action, details)
    values (auth.uid(), 'admin.setting.changed', jsonb_build_object('key', p_key));
end;
$$;
revoke all on function public.admin_set_setting(text, jsonb) from public;
grant execute on function public.admin_set_setting(text, jsonb) to authenticated;
