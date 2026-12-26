-- The teacher's own VAT report (docs/tax-spec.md, sections 4 and 6).
-- How much of an expense's VAT may be deducted is always the teacher's answer: once per kind of expense,
-- or on one document. null / missing = not answered yet, and then no report is made.

alter table public.expense_pages
  add column vat_share text check (vat_share in ('full', 'two_thirds', 'quarter', 'none')),
  add column is_equipment boolean not null default false,
  add column allocation_number_enc text check (allocation_number_enc is null or allocation_number_enc like 'v1:%');

-- For example {"fuel": "two_thirds"}. Only known kinds and answers.
create function public.valid_vat_shares(s jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(s) = 'object'
     and not exists (
       select 1 from jsonb_each(case when jsonb_typeof(s) = 'object' then s else '{}'::jsonb end) e
        where e.key not in ('fuel', 'parts', 'insurance', 'other')
           or e.value not in ('"full"'::jsonb, '"two_thirds"'::jsonb, '"quarter"'::jsonb, '"none"'::jsonb));
$$;
-- A check constraint runs with the rights of whoever writes the row.
revoke all on function public.valid_vat_shares(jsonb) from public, anon;
grant execute on function public.valid_vat_shares(jsonb) to authenticated, service_role;

alter table public.teacher_profiles
  add column vat_shares jsonb not null default '{}'::jsonb check (public.valid_vat_shares(vat_shares));

-- The numbers as they were when the teacher marked "I filed it", in whole shekels, with the confirmation number.
-- Written once with the mark: there is still no update policy.
alter table public.tax_filings
  add column figures jsonb check (figures is null or (jsonb_typeof(figures) = 'object' and pg_column_size(figures) < 2000));

-- Access: the existing own-row policies of the three tables cover the new columns. No admin access.
