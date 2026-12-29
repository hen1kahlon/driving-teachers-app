-- An empty price means "not decided yet". The API sends an empty JSON value as an SQL null, and the column refuses
-- it, so a price that was set once could not be cleared. This passes it on as a JSON null; every check stays where it was.
alter function public.admin_set_setting(text, jsonb) rename to admin_set_setting_checked;
revoke all on function public.admin_set_setting_checked(text, jsonb) from public, anon, authenticated;

create function public.admin_set_setting(p_key text, p_value jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.admin_set_setting_checked(p_key, coalesce(p_value, 'null'::jsonb));
$$;
revoke all on function public.admin_set_setting(text, jsonb) from public, anon;
grant execute on function public.admin_set_setting(text, jsonb) to authenticated;
