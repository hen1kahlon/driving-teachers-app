-- Gives a page back to the monthly OCR allowance when reading it failed on our side.
-- Server only: a teacher who could call this would be able to raise their own allowance.
-- A failed read can still cost money (an answer that was cut off, a timeout), so refunds are limited too:
-- at most one full allowance per month. The most a teacher can send in a month is therefore twice the cap.
alter table public.ocr_usage
  add column refunded int not null default 0 check (refunded >= 0);

create or replace function public.refund_ocr_page(p_teacher uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_cap int;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Jerusalem'))::date;
begin
  select (value #>> '{}')::int into v_cap from public.app_settings where key = 'ocr_monthly_cap';

  update public.ocr_usage u
     set pages = u.pages - 1, refunded = u.refunded + 1
   where u.teacher_id = p_teacher and u.month = v_month
     and u.pages > 0 and u.refunded < coalesce(v_cap, 150);
  return found;
end;
$$;

revoke all on function public.refund_ocr_page(uuid) from public, anon, authenticated;
grant execute on function public.refund_ocr_page(uuid) to service_role;
