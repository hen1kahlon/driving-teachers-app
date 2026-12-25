import "server-only";
import { israelToday } from "@/lib/accountant/period";
import { logEvent } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { calendarCovers, deadlinesFor, type Deadline, type Filing, type TaxProfile } from "./deadlines";

export type LoadedDeadlines = { deadlines: Deadline[]; profile: TaxProfile; hasEmployees: boolean };

/** The signed-in teacher's deadlines, or null when they could not be loaded. Row Level Security: own rows only. */
export async function loadDeadlines(teacherId: string): Promise<LoadedDeadlines | null> {
  const supabase = await createClient();
  const [profile, filings] = await Promise.all([
    supabase
      .from("teacher_profiles")
      .select("business_type, vat_period_months, vat_detailed, advance_method, advance_period_months, business_opened_on, has_employees, created_at")
      .eq("user_id", teacherId)
      .maybeSingle(),
    supabase.from("tax_filings").select("kind, period_start, period_end").eq("teacher_id", teacherId).order("period_end", { ascending: false }).limit(500),
  ]);
  const p = profile.data;
  // Without the marks every report would look unfiled, so nothing is shown instead of something wrong.
  if (profile.error || filings.error || !p?.business_type) {
    logEvent({ event: "tax.deadlines_failed", code: profile.error?.code ?? filings.error?.code ?? "no_details" });
    return null;
  }
  if (!calendarCovers(israelToday())) logEvent({ event: "tax.calendar_missing" });

  const taxProfile: TaxProfile = {
    vatPeriodMonths: p.vat_period_months,
    vatDetailed: p.vat_detailed,
    advanceMethod: p.advance_method,
    advancePeriodMonths: p.advance_period_months,
    businessOpenedOn: p.business_opened_on,
    joinedOn: israelToday(new Date(p.created_at)),
  };
  return { deadlines: deadlinesFor(taxProfile, filings.data as Filing[]), profile: taxProfile, hasEmployees: p.has_employees };
}
