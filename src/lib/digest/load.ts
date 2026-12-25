import "server-only";
import { israelToday, lastCompletedPeriod, periodLabel } from "@/lib/accountant/period";
import { logEvent } from "@/lib/log";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { goesSoon } from "@/lib/video/retention";
import { addMonths, computeDigest, type DigestItem } from "./compute";

/** Loads what the digest needs. Row Level Security: only the signed-in teacher's rows. */
export async function loadDigest(reportPeriodMonths: number): Promise<DigestItem[]> {
  const supabase = await createClient();
  const today = israelToday();
  const since = addMonths(`${today.slice(0, 7)}-01`, -3);
  const due = lastCompletedPeriod(today, reportPeriodMonths);

  const [counted, open, { count: reviewCount }, income, { count: reports }, { data: pkgs }, videos] = await Promise.all([
    selectAll<{ month: string; category: string | null }>(() => supabase.from("expense_pages").select("id, month, category", { count: "exact" }).eq("counted", true).gte("month", since)),
    selectAll<{ status: string }>(() => supabase.from("expense_pages").select("id, status", { count: "exact" }).in("status", ["pending", "processing", "unreadable", "possible_duplicate"])),
    supabase.from("income_reports").select("id", { count: "exact", head: true }).eq("status", "needs_review").is("reviewed_at", null),
    selectAll<{ doc_date: string }>(() => supabase.from("income_lines").select("id, doc_date", { count: "exact" }).eq("counted", true).gte("doc_date", since)),
    supabase.from("income_reports").select("id", { count: "exact", head: true }),
    supabase.from("accountant_packages").select("status").eq("period_start", due.start).eq("period_end", due.end),
    supabase.from("videos").select("status, edited_path, raw_expires_at, raw_deleted_at, edited_expires_at, video_posts(status)").in("status", ["transcript_ready", "ready", "approved", "failed"]).limit(1000),
  ]);

  // The rest of the page does not depend on this, so it still opens.
  if (videos.error) logEvent({ event: "digest.videos_failed", code: videos.error.code ?? "unknown" });

  const n = (s: string[]) => open.filter((p) => s.includes(p.status)).length;
  return computeDigest({
    today,
    countedExpenses: counted,
    expensesWaiting: n(["pending", "processing"]),
    expensesUnreadable: n(["unreadable"]),
    expensesPossibleDuplicate: n(["possible_duplicate"]),
    incomeReportsToReview: reviewCount ?? 0,
    incomeMonths: [...new Set(income.map((l) => `${l.doc_date.slice(0, 7)}-01`))],
    hasEverUploadedIncome: (reports ?? 0) > 0,
    packageState: !pkgs?.length ? "missing" : pkgs.some((p) => p.status === "sent") ? "done" : "unsent",
    packagePeriodText: periodLabel(due),
    packagePeriodStart: due.start,
    videosGoingSoon: (videos.data ?? []).filter((v) => goesSoon(v, v.video_posts)).length,
  });
}
