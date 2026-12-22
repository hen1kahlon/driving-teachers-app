-- Stage 1ה: accountant package. Built only when the teacher approves it.
-- The package (Excel summary + original documents, zipped) is stored encrypted
-- in a private bucket that only the server reads. The admin sees counts only.

create type public.package_status as enum (
  'ready',   -- built after the teacher approved; not sent yet
  'sent',    -- emailed to the accountant by the teacher's approval
  'failed'   -- sending failed; the teacher can download and send by hand
);

create table public.accountant_packages (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  status public.package_status not null default 'ready',
  file_path text not null,                       -- encrypted zip in storage
  file_size int not null,
  income_docs int not null default 0,
  expense_docs int not null default 0,
  missing_docs int not null default 0,           -- pages that waited for the teacher at approval time
  approved_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  check (period_end > period_start)
);

create index accountant_packages_teacher_idx on public.accountant_packages (teacher_id, period_start desc);

alter table public.accountant_packages enable row level security;
create policy "teacher reads own packages" on public.accountant_packages
  for select to authenticated using (teacher_id = (select auth.uid()));
-- Writes only from the server (secret key), so a package cannot be edited by hand.

insert into storage.buckets (id, name, public, file_size_limit)
values ('accountant-packages', 'accountant-packages', false, 52428800)
on conflict (id) do nothing;

-- Admin: counts only.
create or replace function public.admin_package_stats()
returns table (teacher_id uuid, packages bigint, sent bigint, last_package timestamptz)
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
    select p.teacher_id, count(*), count(*) filter (where p.status = 'sent'), max(p.created_at)
      from public.accountant_packages p
     group by p.teacher_id;
end;
$$;

revoke all on function public.admin_package_stats() from public;
grant execute on function public.admin_package_stats() to authenticated;
