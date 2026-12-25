-- What a teacher needs in order to file reports in their own name (docs/tax-spec.md, section 2).
-- Only a licensed dealer (עוסק מורשה) or a company (חברה בע"מ) can use the app.
--
-- national_id_enc keeps its meaning: the number of the BUSINESS (dealer number, or ח.פ for a company),
-- which is what receipts and income reports are compared with. owner_id_enc is the person's own ת.ז.
--
-- Columns are nullable so existing profiles stay valid. business_type is null = details not completed yet;
-- once it is set, everything the forms need must be there.
create type public.business_type as enum ('licensed_dealer', 'company');
create type public.yes_no_unknown as enum ('yes', 'no', 'unknown');
create type public.advance_method as enum ('rate', 'amount', 'none', 'unknown');
create type public.books_basis as enum ('cash', 'accrual', 'unknown');
create type public.filing_access as enum ('personal_area', 'smart_card', 'representative', 'none');

alter table public.teacher_profiles
  add column business_type public.business_type,
  -- Encrypted by the server, like national_id_enc.
  add column owner_id_enc text check (owner_id_enc like 'v1:%'),
  add column business_name_enc text check (business_name_enc like 'v1:%'),
  add column business_street_enc text check (business_street_enc like 'v1:%'),
  add column business_city_enc text check (business_city_enc like 'v1:%'),
  add column business_zip_enc text check (business_zip_enc like 'v1:%'),
  add column tax_file_enc text check (tax_file_enc like 'v1:%'),        -- only when it differs from the number above
  add column business_opened_on date check (business_opened_on >= '1948-01-01'),
  add column vat_period_months smallint check (vat_period_months in (1, 2)),
  add column vat_detailed public.yes_no_unknown,
  add column advance_method public.advance_method,
  add column advance_rate numeric(5, 2) check (advance_rate > 0 and advance_rate <= 100),
  add column advance_period_months smallint check (advance_period_months in (1, 2)),
  add column books_basis public.books_basis,
  add column teaching_vehicles smallint check (teaching_vehicles between 0 and 200),
  add column teaching_motorcycles smallint check (teaching_motorcycles between 0 and 200),
  add column has_employees boolean,
  add column filing_access public.filing_access,
  add column business_confirmed_at timestamptz;

alter table public.teacher_profiles
  add constraint business_details_complete check (
    business_type is null
    or (
      owner_id_enc is not null
      and business_name_enc is not null
      and business_street_enc is not null
      and business_city_enc is not null
      and business_opened_on is not null
      and vat_period_months is not null
      and vat_detailed is not null
      and advance_method is not null
      and books_basis is not null
      and teaching_vehicles is not null
      and teaching_motorcycles is not null
      and teaching_vehicles + teaching_motorcycles > 0
      and has_employees is not null
      and filing_access is not null
      and business_confirmed_at is not null
    )
  ),
  -- A rate and its period exist exactly when the advance is set by rate.
  add constraint advance_rate_matches_method check (
    advance_method is null
    or (advance_method = 'rate' and advance_rate is not null and advance_period_months is not null)
    or (advance_method <> 'rate' and advance_rate is null and advance_period_months is null)
  );

-- Access: the existing own-row policies of teacher_profiles cover the new columns. No admin access.
