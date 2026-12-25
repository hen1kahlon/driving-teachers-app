import "server-only";
import { israelToday, lastCompletedPeriod, periodLabel } from "@/lib/accountant/period";
import { createClient } from "@/lib/supabase/server";
import { deadlineReminders } from "@/lib/tax/deadlines";
import { loadDeadlines } from "@/lib/tax/load";
import { addMonths, computeDigest, type DigestItem } from "./compute";

/** Loads what the digest needs. Row Level Security: only the signed-in teacher's rows. */
export async function loadDigest(teacherId: string, reportPeriodMonths: number): Promise<DigestItem[]> {
  const supabase = await createClient();
  const today = israelToday();
  const since = addMonths(`${today.slice(0, 7)}-01`, -3);
  const due = lastCompletedPeriod(today, reportPeriodMonths);

  const [{ data: counted }, { data: open }, { count: reviewCount }, { data: income }, { count: reports }, { data: pkgs }, tax] = await Promise.all([
    supabase.from("expense_pages").select("month, category").eq("counted", true).gte("month", since).limit(5000),
    supabase.from("expense_pages").select("status").in("status", ["pending", "processing", "unreadable", "possible_duplicate"]).limit(5000),
    supabase.from("income_reports").select("id", { count: "exact", head: true }).eq("status", "needs_review").is("reviewed_at", null),
    supabase.from("income_lines").select("doc_date").eq("counted", true).gte("doc_date", since).limit(20000),
    supabase.from("income_reports").select("id", { count: "exact", head: true }),
    supabase.from("accountant_packages").select("status").eq("period_start", due.start).eq("period_end", due.end),
    loadDeadlines(teacherId),
  ]);

  const n = (s: string[]) => (open ?? []).filter((p) => s.includes(p.status as string)).length;
  const items = computeDigest({
    today,
    countedExpenses: (counted ?? []) as { month: string; category: string | null }[],
    expensesWaiting: n(["pending", "processing"]),
    expensesUnreadable: n(["unreadable"]),
    expensesPossibleDuplicate: n(["possible_duplicate"]),
    incomeReportsToReview: reviewCount ?? 0,
    incomeMonths: [...new Set((income ?? []).map((l) => `${String(l.doc_date).slice(0, 7)}-01`))],
    hasEverUploadedIncome: (reports ?? 0) > 0,
    packageState: !pkgs?.length ? "missing" : pkgs.some((p) => p.status === "sent") ? "done" : "unsent",
    packagePeriodText: periodLabel(due),
    packagePeriodStart: due.start,
  });
  const reminders: DigestItem[] = tax
    ? deadlineReminders(tax.deadlines, today)
    : [{ key: "tax_failed", level: "heads_up", href: "/deadlines", text: "לא הצלחנו לבדוק את מועדי הדיווח שלך. אפשר לנסות שוב בעוד רגע." }];
  // Urgent dates first: they are the only items here with a fine behind them.
  return [...reminders.filter((r) => r.level === "action"), ...items, ...reminders.filter((r) => r.level === "heads_up")];
}
