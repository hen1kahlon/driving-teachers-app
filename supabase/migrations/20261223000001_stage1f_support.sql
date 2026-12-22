-- Stage 1ו: support access by one-time code, with the teacher's consent.
--
-- The admin never sees a teacher's content by default. A teacher can create a
-- one-time code and hand it to support. Redeeming it opens a time-limited,
-- read-only window limited to the scopes the teacher chose. The teacher can
-- cancel at any moment. Every step is written to the append-only audit log,
-- which the teacher can read.
--
-- Only a keyed hash of the code is stored. There is no "sign in as the teacher".

create table public.support_grants (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null unique,
  scopes text[] not null check (
    cardinality(scopes) between 1 and 3
    and scopes <@ array['expenses', 'income', 'accountant']::text[]
  ),
  duration_minutes int not null default 30 check (duration_minutes between 5 and 120),
  -- The code itself is valid for a short time and for one use.
  code_expires_at timestamptz not null default now() + interval '30 minutes',
  redeemed_at timestamptz,
  redeemed_by uuid references auth.users (id),
  access_expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index support_grants_teacher_idx on public.support_grants (teacher_id, created_at desc);

alter table public.support_grants enable row level security;

create policy "teacher reads own grants" on public.support_grants
  for select to authenticated using (teacher_id = (select auth.uid()));

-- The teacher may cancel an open grant. Nothing else about it can be changed by
-- the teacher: creating is done by the server (it holds the code hash key).
create policy "teacher cancels own grant" on public.support_grants
  for update to authenticated
  using (teacher_id = (select auth.uid()) and revoked_at is null)
  with check (teacher_id = (select auth.uid()));

revoke update on public.support_grants from authenticated;
grant update (revoked_at) on public.support_grants to authenticated;

-- Redeems a code once. Server only (secret key): the admin check, the attempt
-- limit and the audit entries happen in the server code that calls this.
create or replace function public.redeem_support_grant(p_hash text, p_admin uuid)
returns table (grant_id uuid, teacher_id uuid, scopes text[], access_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
    update public.support_grants g
       set redeemed_at = now(),
           redeemed_by = p_admin,
           access_expires_at = now() + make_interval(mins => g.duration_minutes)
     where g.code_hash = p_hash
       and g.redeemed_at is null
       and g.revoked_at is null
       and g.code_expires_at > now()
    returning g.id, g.teacher_id, g.scopes, g.access_expires_at;
end;
$$;

revoke all on function public.redeem_support_grant(text, uuid) from public, anon, authenticated;
grant execute on function public.redeem_support_grant(text, uuid) to service_role;

-- Admin: which grants are open right now (no content, no code).
create or replace function public.admin_open_support_grants()
returns table (grant_id uuid, teacher_name text, scopes text[], access_expires_at timestamptz)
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
    select g.id, p.full_name, g.scopes, g.access_expires_at
      from public.support_grants g
      left join public.teacher_profiles p on p.user_id = g.teacher_id
     where g.redeemed_by = (select auth.uid())
       and g.revoked_at is null
       and g.access_expires_at > now()
     order by g.access_expires_at;
end;
$$;

revoke all on function public.admin_open_support_grants() from public;
grant execute on function public.admin_open_support_grants() to authenticated;
