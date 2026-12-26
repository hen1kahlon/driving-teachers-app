import "server-only";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { periodFromRange } from "./period";

/**
 * Every month the signed-in teacher has documents in (YYYY-MM-01), newest first, so old periods can be opened too.
 * Row Level Security: own rows only.
 */
export async function monthsWithData(): Promise<string[]> {
  const supabase = await createClient();
  const [reports, pages] = await Promise.all([
    selectAll<{ period_start: string | null; period_end: string | null }>(() =>
      supabase.from("income_reports").select("id, period_start, period_end", { count: "exact" }).neq("status", "rejected")),
    selectAll<{ month: string }>(() => supabase.from("expense_pages").select("id, month", { count: "exact" }).neq("status", "duplicate")),
  ]);
  const months = new Set(pages.map((p) => p.month));
  for (const r of reports) {
    if (!r.period_start || !r.period_end) continue;
    // A report covers a few years at most. Anything longer is a wrong date, not a list to show.
    for (const m of periodFromRange(r.period_start, r.period_end).months.slice(0, 120)) months.add(m);
  }
  return [...months].sort().reverse();
}
