import "server-only";
import { israelToday, lastCompletedPeriod, periodLabel } from "@/lib/accountant/period";
import { logEvent } from "@/lib/log";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { deadlineReminders } from "@/lib/tax/deadlines";
import { loadDeadlines } from "@/lib/tax/load";
import { goesSoon } from "@/lib/video/retention";
import { addMonths, computeDigest, type DigestItem } from "./compute";

/** Loads what the digest needs. Row Level Security: only the signed-in teacher's rows. */
export async function loadDigest(teacherId: string, reportPeriodMonths: number): Promise<DigestItem[]> {
  const supabase = await createClient();
  const today = israelToday();
  const since = addMonths(`${today.slice(0, 7)}-01`, -3);
  const due = lastCompletedPeriod(today, reportPeriodMonths);

  const [counted, open, review, income, reports, pkgs, videos, tax, duePages, dueLines, profile] = await Promise.all([
    selectAll<{ month: string; category: string | null }>(() => supabase.from("expense_pages").select("id, month, category", { count: "exact" }).eq("counted", true).gte("month", since)),
    selectAll<{ status: string }>(() => supabase.from("expense_pages").select("id, status", { count: "exact" }).in("status", ["pending", "processing", "unreadable", "possible_duplicate"])),
    supabase.from("income_reports").select("id", { count: "exact", head: true }).eq("status", "needs_review").is("reviewed_at", null),
    selectAll<{ doc_date: string }>(() => supabase.from("income_lines").select("id, doc_date", { count: "exact" }).eq("counted", true).gte("doc_date", since)),
    supabase.from("income_reports").select("id", { count: "exact", head: true }),
    supabase.from("accountant_packages").select("status").eq("period_start", due.start).eq("period_end", due.end),
    supabase.from("videos").select("status, edited_path, raw_expires_at, raw_deleted_at, edited_expires_at, video_posts(status)").in("status", ["transcript_ready", "ready", "approved", "failed"]).limit(1000),
    loadDeadlines(teacherId),
    supabase.from("expense_pages").select("id", { count: "exact", head: true }).in("month", due.months),
    supabase.from("income_lines").select("id", { count: "exact", head: true }).gte("doc_date", due.start).lte("doc_date", due.end),
    supabase.from("teacher_profiles").select("created_at").eq("user_id", teacherId).maybeSingle(),
  ]);
  // "Everything is in order" may be said only after everything was really read.
  if ([review, reports, pkgs, duePages, dueLines, profile].some((r) => r.error)) throw new Error("digest_read_failed");

  // The rest of the page does not depend on this, so it still opens.
  if (videos.error) logEvent({ event: "digest.videos_failed", code: videos.error.code ?? "unknown" });

  const n = (s: string[]) => open.filter((p) => s.includes(p.status)).length;
  const items = computeDigest({
    today,
    countedExpenses: counted,
    expensesWaiting: n(["pending", "processing"]),
    expensesUnreadable: n(["unreadable"]),
    expensesPossibleDuplicate: n(["possible_duplicate"]),
    incomeReportsToReview: review.count ?? 0,
    incomeMonths: [...new Set(income.map((l) => `${l.doc_date.slice(0, 7)}-01`))],
    hasEverUploadedIncome: (reports.count ?? 0) > 0,
    packageState: !pkgs.data?.length ? "missing" : pkgs.data.some((p) => p.status === "sent") ? "done" : "unsent",
    packagePeriodText: periodLabel(due),
    packagePeriodStart: due.start,
    packagePeriodEnd: due.end,
    packagePeriodHasData: (duePages.count ?? 0) + (dueLines.count ?? 0) > 0,
    joinedOn: profile.data ? israelToday(new Date(profile.data.created_at)) : null,
    videosGoingSoon: (videos.data ?? []).filter((v) => goesSoon(v, v.video_posts)).length,
  });
  const reminders: DigestItem[] = tax
    ? deadlineReminders(tax.deadlines, today)
    : [{ key: "tax_failed", level: "heads_up", href: "/deadlines", text: "לא הצלחנו לבדוק את מועדי הדיווח שלך. אפשר לנסות שוב בעוד רגע." }];
  // Urgent dates first: they are the only items here with a fine behind them.
  return [...reminders.filter((r) => r.level === "action"), ...items, ...reminders.filter((r) => r.level === "heads_up")];
}
