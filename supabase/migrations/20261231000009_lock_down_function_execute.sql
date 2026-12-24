-- Lock down EXECUTE on SECURITY DEFINER functions in public.
-- Supabase grants EXECUTE to anon/authenticated on new functions by default,
-- and "revoke from public" alone does not remove those direct grants.
-- Rules:
--   * nobody signed-out can call these functions, except real_teachers_open()
--     (it only returns whether the launch gates are closed);
--   * trigger-only functions are not callable by signed-in users either;
--   * functions meant for signed-in users keep their explicit grants
--     (granted per function in the earlier migrations);
--   * new functions in public are not executable by public/anon by default.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
  loop
    execute format('revoke execute on function %s from public', r.sig);
    if r.proname <> 'real_teachers_open' then
      execute format('revoke execute on function %s from anon', r.sig);
    end if;
    if r.proname in ('handle_new_user', 'leads_set_expiry', 'videos_open_upload_cap', 'queue_email_change_notice') then
      execute format('revoke execute on function %s from authenticated', r.sig);
    end if;
  end loop;
end $$;

alter default privileges for role postgres in schema public revoke execute on functions from public, anon;
