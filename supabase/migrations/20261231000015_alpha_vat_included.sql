-- Alpha Drive reports have one amount per row and no VAT column (docs/tax-spec.md, section 4).
-- The teacher confirms once that these amounts include VAT, and only then is the VAT worked out from them.
-- null = not confirmed: the VAT is shown as unknown, never as zero.
alter table public.teacher_profiles add column alpha_vat_included_at timestamptz;

-- Access: the existing own-row policies of teacher_profiles cover the new column. No admin access.
