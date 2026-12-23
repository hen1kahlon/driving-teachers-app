-- Stage 5: inquiries (leads). A public page per teacher collects a minimal inquiry; the teacher answers it
-- in one tap on WhatsApp. Only a first name, a phone and a few choices are kept (no ID, no documents, no birth date).
-- Leads are deleted automatically after the teacher's retention period (default 90 days, set with the owner and a lawyer).
create table public.lead_pages (
  teacher_id uuid primary key references auth.users (id) on delete cascade,
  slug text not null unique default substr(md5(random()::text || clock_timestamp()::text), 1, 10) check (slug ~ '^[a-f0-9]{10}$'),
  enabled boolean not null default false,
  retention_days int not null default 90 check (retention_days between 7 and 365),
  created_at timestamptz not null default now()
);
alter table public.lead_pages enable row level security;
create policy "teacher reads own lead page" on public.lead_pages for select to authenticated using (teacher_id = auth.uid());
create policy "teacher creates own lead page" on public.lead_pages for insert to authenticated with check (teacher_id = auth.uid());
create policy "teacher updates own lead page" on public.lead_pages for update to authenticated using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
revoke all on public.lead_pages from anon, authenticated;
grant select on public.lead_pages to authenticated;
grant insert (teacher_id, enabled, retention_days) on public.lead_pages to authenticated;
grant update (enabled, retention_days) on public.lead_pages to authenticated;

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  first_name text not null check (char_length(btrim(first_name)) between 1 and 40),
  phone text not null check (phone ~ '^0[0-9]{8,9}$'),
  license text not null check (license in ('A', 'A1', 'A2', 'upgrade', 'B', 'other')),
  area text check (area is null or char_length(area) <= 60),
  theory text not null default 'unknown' check (theory in ('done', 'studying', 'not_started', 'unknown')),
  preferred_times text check (preferred_times is null or char_length(preferred_times) <= 120),
  is_minor boolean not null default false,
  source text not null default 'direct' check (source ~ '^[a-z0-9_]{1,20}$'),
  status text not null default 'new' check (status in ('new', 'contacted', 'lesson', 'closed')),
  created_at timestamptz not null default now(),
  first_response_at timestamptz,
  expires_at timestamptz not null
);
create index leads_teacher_idx on public.leads (teacher_id, created_at desc);
create index leads_expiry_idx on public.leads (expires_at);

alter table public.leads enable row level security;
create policy "teacher reads own leads" on public.leads for select to authenticated using (teacher_id = auth.uid());
create policy "teacher updates own leads" on public.leads for update to authenticated using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
create policy "teacher deletes own leads" on public.leads for delete to authenticated using (teacher_id = auth.uid());
revoke all on public.leads from anon, authenticated;
grant select, delete on public.leads to authenticated;
grant update (status, first_response_at) on public.leads to authenticated;

-- Retention comes from the teacher's page settings, never from the visitor.
create or replace function public.leads_set_expiry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.expires_at := now() + make_interval(days => coalesce((select retention_days from public.lead_pages where teacher_id = new.teacher_id), 90));
  return new;
end;
$$;
create trigger leads_set_expiry before insert on public.leads for each row execute function public.leads_set_expiry();

-- Called by the scheduler through the server (service role only).
create or replace function public.purge_expired_leads()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.leads where expires_at < now();
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.purge_expired_leads() from public, anon, authenticated;
grant execute on function public.purge_expired_leads() to service_role;
