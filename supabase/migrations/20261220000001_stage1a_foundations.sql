-- Stage 1א: foundations.
-- Teachers, roles, driving-school list, subscription shell (no billing),
-- app settings, launch gates, append-only audit log.
--
-- Privacy rules enforced here, in the database, not only in the UI:
--   * Every teacher row is visible only to its owner (Row Level Security).
--   * Sensitive fields (national id, accountant details) are stored encrypted
--     by the server before they reach this database. The database never sees
--     the plain values and never holds the key.
--   * Admins never read teacher tables directly. They get operational data only
--     through admin_* functions, and only with a two-factor session (aal2).
--   * The audit log cannot be updated or deleted, by anyone.
--   * New sign-ups are refused while the launch gates are closed, except for
--     test accounts on the allowlist.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('teacher', 'admin');
create type public.management_software as enum ('adi_mobile', 'alpha_drive', 'other', 'none');
create type public.subscription_status as enum ('trial', 'active', 'canceled');
create type public.school_status as enum ('verified', 'pending');
create type public.school_source as enum ('seed', 'teacher', 'admin', 'import');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Normalizes a school name so that "אקספרס" and "בית ספר לנהיגה אקספרס"
-- are recognized as the same school.
create or replace function public.normalize_school_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(
      regexp_replace(
        lower(coalesce(p_name, '')),
        '["''`׳״.,\-–_()/\\]', ' ', 'g'),
      '(^|\s)(בית\s+ספר\s+לנהיגה|בית\s+הספר\s+לנהיגה|ביה\s*ס\s+לנהיגה|בי\s*ס\s+לנהיגה|לימוד\s+נהיגה|נהיגה|בע\s*מ)(?=\s|$)', ' ', 'g'),
    '\s+', ' ', 'g'));
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------------
create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'teacher',
  created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

create policy "user reads own role" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

-- True only for an admin whose session passed two-factor authentication.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role = 'admin'
  ) and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- App settings (name and price are parameters, never hard-coded)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;

-- Only non-secret, display settings are listed here.
create policy "anyone reads public settings" on public.app_settings
  for select to anon, authenticated
  using (key in ('app_name', 'monthly_price', 'trial_days', 'default_report_period_months'));

insert into public.app_settings (key, value) values
  ('app_name', to_jsonb('שם זמני'::text)),          -- not decided yet
  ('monthly_price', 'null'::jsonb),                    -- not decided yet
  ('trial_days', '30'::jsonb),
  ('default_report_period_months', '2'::jsonb),
  ('test_signup_allowlist', '[]'::jsonb);              -- emails allowed while gates are closed

-- ---------------------------------------------------------------------------
-- Launch gates: real teachers cannot sign up until every gate is done.
-- ---------------------------------------------------------------------------
create table public.launch_gates (
  id text primary key,
  title_he text not null,
  done boolean not null default false,
  done_at timestamptz,
  note text
);

alter table public.launch_gates enable row level security;
-- No policies: readable and changeable only by the service role, so a gate
-- can be closed only by someone with server access, deliberately.

insert into public.launch_gates (id, title_he) values
  ('kms_tel_aviv', 'העברת מפתח ההצפנה ל-AWS KMS באזור תל אביב'),
  ('anthropic_zdr', 'הסכם "בלי שמירה" (Zero Data Retention) מול Anthropic לתמונות OCR'),
  ('lawyer_review', 'בדיקה עם עורך דין: חוק הגנת הפרטיות (תיקון 13), העברת מידע לחו"ל, תנאי שימוש ומדיניות פרטיות');

create or replace function public.real_teachers_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.launch_gates where not done);
$$;

revoke all on function public.real_teachers_open() from public;
grant execute on function public.real_teachers_open() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Driving schools
-- ---------------------------------------------------------------------------
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  city text check (city is null or char_length(btrim(city)) <= 60),
  normalized_name text generated always as (public.normalize_school_name(name)) stored,
  status public.school_status not null default 'pending',
  source public.school_source not null,
  merged_into_id uuid references public.schools (id),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (merged_into_id is null or merged_into_id <> id)
);

create index schools_normalized_idx on public.schools (normalized_name);
create unique index schools_one_active_per_name_city
  on public.schools (normalized_name, coalesce(public.normalize_school_name(city), ''))
  where merged_into_id is null;

alter table public.schools enable row level security;

-- Teachers see verified schools, plus the ones they added themselves.
create policy "teacher reads schools" on public.schools
  for select to authenticated
  using (merged_into_id is null and (status = 'verified' or created_by = (select auth.uid())));

create policy "admin reads all schools" on public.schools
  for select to authenticated
  using ((select public.is_admin()));

-- Adds a school a teacher did not find, or returns the existing one when the
-- normalized name (and city) already exists, with existed = true so the app can
-- tell the teacher "we found a similar name". Teachers cannot insert directly.
create or replace function public.add_school(p_name text, p_city text default null)
returns table (id uuid, name text, city text, existed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_existed boolean := true;
  v_norm text := public.normalize_school_name(p_name);
  v_city_norm text := coalesce(public.normalize_school_name(p_city), '');
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 or v_norm = '' then
    raise exception 'invalid school name' using errcode = '22023';
  end if;

  select s.id into v_id from public.schools s
   where s.normalized_name = v_norm
     and s.merged_into_id is null
     and (coalesce(public.normalize_school_name(s.city), '') = v_city_norm or v_city_norm = '' or s.city is null)
   order by (s.status = 'verified') desc, s.created_at
   limit 1;

  if v_id is null then
    v_existed := false;
    insert into public.schools (name, city, status, source, created_by)
    values (btrim(p_name), nullif(btrim(coalesce(p_city, '')), ''), 'pending', 'teacher', auth.uid())
    returning schools.id into v_id;
  end if;

  return query select s.id, s.name, s.city, v_existed from public.schools s where s.id = v_id;
end;
$$;

revoke all on function public.add_school(text, text) from public;
grant execute on function public.add_school(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Teacher profiles
-- ---------------------------------------------------------------------------
create table public.teacher_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone text not null check (phone ~ '^0[0-9]{8,9}$'),
  school_id uuid references public.schools (id),
  software public.management_software not null,
  software_other text check (software_other is null or char_length(software_other) <= 60),
  -- Encrypted by the server (AES-256-GCM, per-teacher key). Format: v1:<iv>:<tag>:<ciphertext>
  national_id_enc text not null check (national_id_enc like 'v1:%'),
  accountant_name_enc text check (accountant_name_enc is null or accountant_name_enc like 'v1:%'),
  accountant_email_enc text check (accountant_email_enc is null or accountant_email_enc like 'v1:%'),
  report_period_months smallint not null default 2 check (report_period_months between 1 and 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger teacher_profiles_touch before update on public.teacher_profiles
  for each row execute function public.touch_updated_at();

alter table public.teacher_profiles enable row level security;

create policy "teacher reads own profile" on public.teacher_profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "teacher inserts own profile" on public.teacher_profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "teacher updates own profile" on public.teacher_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- No admin policy on purpose. No delete policy: account deletion is a server flow.

-- ---------------------------------------------------------------------------
-- Per-teacher data keys (wrapped by the master key; never readable by clients)
-- ---------------------------------------------------------------------------
create table public.teacher_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  wrapped_key text not null,
  key_provider text not null check (key_provider in ('env', 'aws-kms')),
  key_version int not null default 1,
  created_at timestamptz not null default now()
);

alter table public.teacher_keys enable row level security;
-- No policies at all: only the server (service role) can read wrapped keys.

-- ---------------------------------------------------------------------------
-- Subscriptions (structure only; no billing in stage 1)
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status public.subscription_status not null default 'trial',
  trial_started_at timestamptz not null default now(),
  trial_ends_at timestamptz not null,
  canceled_at timestamptz,
  updated_at timestamptz not null default now()
);

create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function public.touch_updated_at();

alter table public.subscriptions enable row level security;

create policy "teacher reads own subscription" on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Audit log (append-only; no personal content in details)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  teacher_id uuid,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_teacher_idx on public.audit_log (teacher_id, created_at desc);

alter table public.audit_log enable row level security;

create policy "teacher reads own audit trail" on public.audit_log
  for select to authenticated using (teacher_id = (select auth.uid()));

create or replace function public.audit_log_is_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;

create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function public.audit_log_is_append_only();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public.audit_log_is_append_only();

revoke update, delete, truncate on public.audit_log from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- New user: gate check, role, trial subscription
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allow jsonb;
  v_trial_days int;
begin
  if not public.real_teachers_open() then
    select value into v_allow from public.app_settings where key = 'test_signup_allowlist';
    if v_allow is null or not (v_allow ? lower(coalesce(new.email, ''))) then
      raise exception 'signups are closed until launch gates are done'
        using errcode = '42501';
    end if;
  end if;

  select coalesce((value #>> '{}')::int, 30) into v_trial_days
    from public.app_settings where key = 'trial_days';

  insert into public.user_roles (user_id, role) values (new.id, 'teacher');
  insert into public.subscriptions (user_id, status, trial_started_at, trial_ends_at)
    values (new.id, 'trial', now(), now() + make_interval(days => coalesce(v_trial_days, 30)));
  insert into public.audit_log (actor_id, teacher_id, action)
    values (new.id, new.id, 'account.created');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Admin: operational view only (no national id, no accountant, no documents)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_teachers()
returns table (
  user_id uuid,
  full_name text,
  email text,
  signed_up_at timestamptz,
  last_sign_in_at timestamptz,
  school_name text,
  software public.management_software,
  subscription_status public.subscription_status,
  trial_ends_at timestamptz
)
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
    select u.id, p.full_name, u.email::text, u.created_at, u.last_sign_in_at,
           s.name, p.software, sub.status, sub.trial_ends_at
      from auth.users u
      join public.user_roles r on r.user_id = u.id and r.role = 'teacher'
      left join public.teacher_profiles p on p.user_id = u.id
      left join public.schools s on s.id = p.school_id
      left join public.subscriptions sub on sub.user_id = u.id
     order by u.created_at desc;
end;
$$;

revoke all on function public.admin_list_teachers() from public;
grant execute on function public.admin_list_teachers() to authenticated;

-- Merges a duplicate school into another and moves teachers over.
create or replace function public.admin_merge_schools(p_from uuid, p_into uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  if p_from = p_into then
    raise exception 'cannot merge a school into itself' using errcode = '22023';
  end if;
  update public.teacher_profiles set school_id = p_into where school_id = p_from;
  update public.schools set merged_into_id = p_into where id = p_from;
  update public.schools set status = 'verified' where id = p_into;
  insert into public.audit_log (actor_id, action, details)
    values (auth.uid(), 'admin.schools.merged', jsonb_build_object('from', p_from, 'into', p_into));
end;
$$;

revoke all on function public.admin_merge_schools(uuid, uuid) from public;
grant execute on function public.admin_merge_schools(uuid, uuid) to authenticated;

create or replace function public.admin_verify_school(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor session required' using errcode = '42501';
  end if;
  update public.schools set status = 'verified' where id = p_id and merged_into_id is null;
  insert into public.audit_log (actor_id, action, details)
    values (auth.uid(), 'admin.schools.verified', jsonb_build_object('school', p_id));
end;
$$;

revoke all on function public.admin_verify_school(uuid) from public;
grant execute on function public.admin_verify_school(uuid) to authenticated;
