-- Stage 1ד part B: smart scan from the camera.
-- A scan keeps the photo as taken (the upload's original) and the flattened,
-- cleaned page (the page image). The teacher may pick the month a scan belongs
-- to; it is used only when the receipt shows no readable date.
alter table public.expense_uploads
  add column target_month date check (target_month is null or target_month = date_trunc('month', target_month)::date);
