-- Who signed the terms of use, when, and which text. One row for each version, never changed and never removed by hand.
create table public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  version text not null check (length(version) between 1 and 20),
  text_hash text not null check (text_hash ~ '^[0-9a-f]{64}$'),
  signed_name text not null check (length(signed_name) between 3 and 80),
  accepted_at timestamptz not null default now(),
  unique (teacher_id, version)
);

alter table public.terms_acceptances enable row level security;

create policy "teacher reads own acceptances" on public.terms_acceptances
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "teacher signs for themself" on public.terms_acceptances
  for insert to authenticated with check (teacher_id = (select auth.uid()));
-- No update and no delete. The time is not a column the teacher may send: the database sets it.
revoke all on public.terms_acceptances from public, anon, authenticated;
grant select on public.terms_acceptances to authenticated;
grant insert (teacher_id, version, text_hash, signed_name) on public.terms_acceptances to authenticated;
