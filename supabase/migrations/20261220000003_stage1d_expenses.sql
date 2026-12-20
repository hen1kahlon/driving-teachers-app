-- Stage 1ד part A: expense files, pages read by OCR, monthly OCR cap.
-- Invented data only until the launch gates are done (see launch_gates).

create type public.expense_category as enum ('fuel', 'parts', 'insurance', 'other');
create type public.expense_page_status as enum (
  'pending',             -- waiting for OCR
  'processing',          -- OCR running now
  'accepted',            -- read and counted
  'unreadable',          -- teacher must look: could not read / not an expense
  'possible_duplicate',  -- teacher must decide; not counted meanwhile
  'duplicate'            -- not counted (same file page again, or teacher said duplicate)
);
create type public.expense_channel as enum ('upload', 'share', 'camera', 'email');

-- One uploaded file (PDF, photo, screenshot or ZIP). The original is kept unchanged, encrypted.
create table public.expense_uploads (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  channel public.expense_channel not null default 'upload',
  file_kind text not null,
  file_sha256 text not null,
  file_path text not null,
  file_size int not null,
  original_name_enc text check (original_name_enc is null or original_name_enc like 'v1:%'),
  page_count int not null default 0,
  skipped_files int not null default 0,     -- files inside a ZIP we could not read
  created_at timestamptz not null default now(),
  unique (teacher_id, file_sha256)
);

-- One page = one expense document.
create table public.expense_pages (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  upload_id uuid not null references public.expense_uploads (id) on delete cascade,
  page_index int not null,                  -- 1-based, order inside the upload
  page_sha256 text not null,
  image_path text not null,                 -- encrypted page image in storage
  status public.expense_page_status not null default 'pending',
  processing_started_at timestamptz,
  ocr_model text,
  ocr_at timestamptz,
  document_type text,
  category public.expense_category,
  doc_date date,
  doc_time text,
  month date not null,                      -- first day of the month the expense belongs to
  total_amount numeric(12, 2),
  vat_amount numeric(12, 2),
  vendor_name_enc text check (vendor_name_enc is null or vendor_name_enc like 'v1:%'),
  vendor_business_id_enc text check (vendor_business_id_enc is null or vendor_business_id_enc like 'v1:%'),
  invoice_number_enc text check (invoice_number_enc is null or invoice_number_enc like 'v1:%'),
  transaction_number_enc text check (transaction_number_enc is null or transaction_number_enc like 'v1:%'),
  vehicle_number_enc text check (vehicle_number_enc is null or vehicle_number_enc like 'v1:%'),
  flags text[] not null default '{}',       -- codes only
  duplicate_of uuid references public.expense_pages (id) on delete set null,
  edited_by_teacher boolean not null default false,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  counted boolean generated always as (status = 'accepted') stored,
  unique (upload_id, page_index),
  check (status <> 'accepted' or total_amount is not null),
  check (month = date_trunc('month', month)::date)
);

create index expense_pages_teacher_month_idx on public.expense_pages (teacher_id, month);
create index expense_pages_teacher_sha_idx on public.expense_pages (teacher_id, page_sha256);
create index expense_pages_dup_idx on public.expense_pages (teacher_id, doc_date, total_amount);
create index expense_pages_pending_idx on public.expense_pages (teacher_id, created_at) where status in ('pending', 'processing');

alter table public.expense_uploads enable row level security;
alter table public.expense_pages enable row level security;

create policy "teacher reads own expense uploads" on public.expense_uploads
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "teacher adds own expense uploads" on public.expense_uploads
  for insert to authenticated with check (teacher_id = (select auth.uid()));
create policy "teacher deletes own expense uploads" on public.expense_uploads
  for delete to authenticated using (teacher_id = (select auth.uid()));

create policy "teacher reads own expense pages" on public.expense_pages
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "teacher adds own expense pages" on public.expense_pages
  for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and exists (select 1 from public.expense_uploads u where u.id = upload_id and u.teacher_id = (select auth.uid()))
  );
create policy "teacher updates own expense pages" on public.expense_pages
  for update to authenticated
  using (teacher_id = (select auth.uid()))
  with check (teacher_id = (select auth.uid()));
create policy "teacher deletes own expense pages" on public.expense_pages
  for delete to authenticated using (teacher_id = (select auth.uid()));

-- Private bucket for encrypted originals and page images. No storage policies:
-- only the server (secret key) can read or write it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('expense-files', 'expense-files', false, 10485760)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Monthly OCR cap per teacher (pages sent to OCR, Israel calendar month).
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('ocr_monthly_cap', '150'::jsonb),
  ('ocr_alert_at', '100'::jsonb)
on conflict (key) do nothing;

create policy "anyone reads ocr limits" on public.app_settings
  for select to authenticated
  using (key in ('ocr_monthly_cap', 'ocr_alert_at'));

create table public.ocr_usage (
  teacher_id uuid not null references auth.users (id) on delete cascade,
  month date not null,
  pages int not null default 0 check (pages >= 0),
  primary key (teacher_id, month)
);

alter table public.ocr_usage enable row level security;
-- Teachers read their own count. Nobody writes it directly: only reserve_ocr_page().
create policy "teacher reads own ocr usage" on public.ocr_usage
  for select to authenticated using (teacher_id = (select auth.uid()));

-- Takes one page from this month's allowance. Returns the new count,
-- or -1 when the cap is reached (the page then waits, nothing is sent).
create or replace function public.reserve_ocr_page()
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_cap int;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Jerusalem'))::date;
  v_pages int;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select coalesce((value #>> '{}')::int, 150) into v_cap from public.app_settings where key = 'ocr_monthly_cap';
  v_cap := coalesce(v_cap, 150);

  insert into public.ocr_usage as u (teacher_id, month, pages)
  values (v_uid, v_month, 1)
  on conflict (teacher_id, month) do update
    set pages = u.pages + 1
    where u.pages < v_cap
  returning pages into v_pages;

  if v_pages is null or v_pages > v_cap then
    return -1;
  end if;
  return v_pages;
end;
$$;

revoke all on function public.reserve_ocr_page() from public;
grant execute on function public.reserve_ocr_page() to authenticated;

-- Admin sees counts only, never content or amounts.
create or replace function public.admin_expense_stats()
returns table (teacher_id uuid, pages bigint, unreadable bigint, ocr_pages_this_month int, last_upload timestamptz)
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
    select p.teacher_id,
           count(*),
           count(*) filter (where p.status = 'unreadable'),
           coalesce((select u.pages from public.ocr_usage u
                      where u.teacher_id = p.teacher_id
                        and u.month = date_trunc('month', (now() at time zone 'Asia/Jerusalem'))::date), 0),
           max(p.created_at)
      from public.expense_pages p
     group by p.teacher_id;
end;
$$;

revoke all on function public.admin_expense_stats() from public;
grant execute on function public.admin_expense_stats() to authenticated;
