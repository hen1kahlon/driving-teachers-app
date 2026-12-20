-- Stage 1ג: income reports.
-- Reports are read only from the PDF text layer, on our server. They are never
-- sent to any outside service or AI. The original file is stored unchanged,
-- encrypted with the teacher's key, in a private bucket only the server reads.

create type public.income_source as enum ('adi_mobile', 'alpha_drive');
create type public.income_report_status as enum ('accepted', 'needs_review', 'rejected');
create type public.income_channel as enum ('upload', 'share', 'email');

create table public.income_reports (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  source public.income_source,                 -- null when the format was not recognized
  status public.income_report_status not null,
  channel public.income_channel not null default 'upload',
  parser_version text,
  file_sha256 text not null,
  file_path text,                              -- encrypted original in storage
  file_size int not null,
  original_name_enc text check (original_name_enc is null or original_name_enc like 'v1:%'),
  period_start date,
  period_end date,
  line_count int not null default 0,
  total_amount numeric(12, 2),                 -- after VAT (Adi Mobile) or paid (Alpha Drive)
  total_vat numeric(12, 2),
  total_before_vat numeric(12, 2),
  -- Check results: codes, row positions and amounts only. Never names or id numbers.
  checks jsonb not null default '{}'::jsonb,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (teacher_id, file_sha256)
);

create index income_reports_teacher_idx on public.income_reports (teacher_id, created_at desc);

create table public.income_lines (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.income_reports (id) on delete cascade,
  teacher_id uuid not null references auth.users (id) on delete cascade,
  source public.income_source not null,
  position int not null,                       -- 1-based row in the report
  row_number int,                              -- "#" in Adi Mobile
  doc_number text not null,
  doc_type text,
  doc_date date not null,
  doc_time text,
  customer_name_enc text not null check (customer_name_enc like 'v1:%'),
  customer_id_enc text check (customer_id_enc is null or customer_id_enc like 'v1:%'),
  description text,                            -- Alpha Drive "בעבור"; Adi Mobile's internal code is not kept
  quantity int not null default 1,
  payment_method text,                         -- kept, not shown to the accountant
  vehicle text,
  amount_before_vat numeric(12, 2),
  vat numeric(12, 2),
  amount numeric(12, 2) not null,
  invoice_amount numeric(12, 2),
  is_credit boolean not null default false,
  flags text[] not null default '{}',
  counted boolean not null default true,       -- the teacher can exclude a line (e.g. a real duplicate)
  unique (report_id, position)
);

create index income_lines_teacher_doc_idx on public.income_lines (teacher_id, source, doc_number);
create index income_lines_teacher_date_idx on public.income_lines (teacher_id, doc_date);

alter table public.income_reports enable row level security;
alter table public.income_lines enable row level security;

create policy "teacher reads own reports" on public.income_reports
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "teacher adds own reports" on public.income_reports
  for insert to authenticated with check (teacher_id = (select auth.uid()));
create policy "teacher updates own reports" on public.income_reports
  for update to authenticated
  using (teacher_id = (select auth.uid()))
  with check (teacher_id = (select auth.uid()));
create policy "teacher deletes own reports" on public.income_reports
  for delete to authenticated using (teacher_id = (select auth.uid()));

create policy "teacher reads own lines" on public.income_lines
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "teacher adds own lines" on public.income_lines
  for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and exists (select 1 from public.income_reports r where r.id = report_id and r.teacher_id = (select auth.uid()))
  );
create policy "teacher updates own lines" on public.income_lines
  for update to authenticated
  using (teacher_id = (select auth.uid()))
  with check (teacher_id = (select auth.uid()));
-- No admin policies on purpose. Lines are deleted with their report.

-- Income reports by email are off by default; the teacher may turn it on
-- after being told the report passes through a US server for 30 days.
alter table public.teacher_profiles
  add column income_email_enabled boolean not null default false,
  add column income_email_enabled_at timestamptz;

-- Private bucket for encrypted originals. No storage policies: only the server
-- (secret key) can read or write it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('income-reports', 'income-reports', false, 10485760)
on conflict (id) do nothing;

-- Admin sees counts only, never content.
create or replace function public.admin_income_stats()
returns table (teacher_id uuid, reports bigint, rejected bigint, last_upload timestamptz)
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
    select r.teacher_id, count(*), count(*) filter (where r.status = 'rejected'), max(r.created_at)
      from public.income_reports r
     group by r.teacher_id;
end;
$$;

revoke all on function public.admin_income_stats() from public;
grant execute on function public.admin_income_stats() to authenticated;
