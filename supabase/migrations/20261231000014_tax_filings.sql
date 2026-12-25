-- "I filed it": the teacher's own mark that a report was filed, so its reminder stops.
-- No amounts and no confirmation numbers. The app does not know whether it was really filed.
create type public.tax_filing_kind as enum ('vat', 'advance');

create table public.tax_filings (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  kind public.tax_filing_kind not null,
  period_start date not null check (extract(day from period_start) = 1),
  period_end date not null,
  created_at timestamptz not null default now(),
  -- One or two whole months.
  constraint tax_filings_period check (
    period_end = (period_start + interval '1 month' - interval '1 day')::date
    or period_end = (period_start + interval '2 months' - interval '1 day')::date
  ),
  unique (teacher_id, kind, period_end)
);

alter table public.tax_filings enable row level security;

create policy "teacher reads own filings" on public.tax_filings
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "teacher marks own filings" on public.tax_filings
  for insert to authenticated with check (teacher_id = (select auth.uid()));
create policy "teacher unmarks own filings" on public.tax_filings
  for delete to authenticated using (teacher_id = (select auth.uid()));
-- No update policy: a mark is added or removed. No admin policy on purpose.
