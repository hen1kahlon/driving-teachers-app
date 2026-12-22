-- Stage 4: subscription packages. Limits live in the database, are edited only by an admin,
-- and are enforced on the server (never in the browser).
create table public.plans (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,19}$'),
  name_he text not null check (char_length(btrim(name_he)) between 1 and 40),
  price_monthly numeric check (price_monthly is null or (price_monthly >= 0 and price_monthly <= 10000)),
  edit_minutes int not null check (edit_minutes between 0 and 100000),
  posts int not null check (posts between 0 and 100000),
  sort int not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.plans enable row level security;
create policy "signed-in users read plans" on public.plans for select to authenticated using (true);
revoke all on public.plans from anon, authenticated;
grant select on public.plans to authenticated;

-- Starting limits. Prices stay empty until the owner decides.
insert into public.plans (id, name_he, price_monthly, edit_minutes, posts, sort) values
  ('starter', 'בסיס', null, 30, 10, 1),
  ('pro', 'מקצועי', null, 120, 60, 2),
  ('school', 'בית ספר', null, 400, 300, 3);

alter table public.subscriptions add column plan_id text not null default 'starter' references public.plans (id);

create or replace function public.admin_save_plan(p_id text, p_name text, p_price numeric, p_minutes int, p_posts int, p_sort int, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  insert into public.plans (id, name_he, price_monthly, edit_minutes, posts, sort, active)
    values (p_id, btrim(p_name), p_price, p_minutes, p_posts, p_sort, p_active)
  on conflict (id) do update
    set name_he = excluded.name_he, price_monthly = excluded.price_monthly, edit_minutes = excluded.edit_minutes,
        posts = excluded.posts, sort = excluded.sort, active = excluded.active, updated_at = now();
  insert into public.audit_log (actor_id, action, details)
    values (auth.uid(), 'admin.plan.saved', jsonb_build_object('plan', p_id));
end;
$$;
revoke all on function public.admin_save_plan(text, text, numeric, int, int, int, boolean) from public;
grant execute on function public.admin_save_plan(text, text, numeric, int, int, int, boolean) to authenticated;

create or replace function public.admin_set_plan(p_user uuid, p_plan text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  update public.subscriptions set plan_id = p_plan where user_id = p_user;
  if not found then
    raise exception 'subscription not found' using errcode = '22023';
  end if;
  insert into public.audit_log (actor_id, teacher_id, action, details)
    values (auth.uid(), p_user, 'admin.plan.assigned', jsonb_build_object('plan', p_plan));
end;
$$;
revoke all on function public.admin_set_plan(uuid, text) from public;
grant execute on function public.admin_set_plan(uuid, text) to authenticated;
