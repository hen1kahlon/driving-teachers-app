import Link from "next/link";
import { notFound } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { CATEGORY_HE, PAGE_FLAG_HE, PAGE_STATUS_HE } from "@/lib/expenses/messages";
import { SOURCE_HE, reportBadge } from "@/lib/income/messages";
import { PAGE_COLUMNS, fmtDay, fmtMoney, toViews, type PageRow } from "@/lib/expenses/view";
import { SCOPE_HE, SCOPES, type Scope } from "@/lib/support/grant";
import { audit, requireSupportAccess } from "@/lib/support/service";
import { createServiceClient } from "@/lib/supabase/server";
import { requireAdmin } from "../../../guard";

export const metadata = { title: "גישת תמיכה" };

const PAGE_LIMIT = 100;
const PACKAGE_STATUS_HE: Record<string, string> = { ready: "מוכנה, לא נשלחה", sent: "נשלחה", failed: "השליחה נכשלה" };

/**
 * Read-only views for a consented support session. Each one passes through
 * requireSupportAccess (admin + 2FA + open grant + scope) and writes a line to
 * the teacher's audit log. Student names and id numbers are never selected.
 */
export default async function SupportScope({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; scope: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { id, scope } = await params;
  const { month } = await searchParams;
  const adminId = await requireAdmin();
  if (!(SCOPES as readonly string[]).includes(scope)) notFound();
  const grant = await requireSupportAccess(id, scope as Scope);
  if (!grant) notFound();
  const svc = createServiceClient();
  const validMonth = month && /^\d{4}-\d{2}-01$/.test(month) ? month : undefined;

  let body: React.ReactNode;
  let count = 0;

  if (scope === "expenses") {
    let q = svc.from("expense_pages").select(PAGE_COLUMNS).eq("teacher_id", grant.teacherId).order("doc_date", { ascending: false }).limit(PAGE_LIMIT);
    if (validMonth) q = q.eq("month", validMonth);
    const { data, error } = await q;
    if (error) throw new Error("support_view_failed");
    const rows = await toViews(grant.teacherId, data as unknown as PageRow[]);
    count = rows.length;
    body = (
      <div className="card">
        {rows.length === 0 && <p className="muted">אין עמודים.</p>}
        {rows.map((r) => (
          <div className="row" key={r.id}>
            <span>
              {fmtDay(r.doc_date)} {r.vendor ?? "(ללא ספק)"} · {r.category ? CATEGORY_HE[r.category] ?? r.category : "ללא קטגוריה"}
              {r.flags.length > 0 && <span className="muted"> · {r.flags.map((f) => PAGE_FLAG_HE[f] ?? f).join(" ")}</span>}
            </span>
            <span>
              {fmtMoney(r.total_amount)} <span className="muted">{PAGE_STATUS_HE[r.status] ?? r.status}</span>
            </span>
          </div>
        ))}
        {count === PAGE_LIMIT && <p className="muted">מוצגים {PAGE_LIMIT} העמודים האחרונים. אפשר לסנן לפי חודש: ?month=YYYY-MM-01</p>}
      </div>
    );
  } else if (scope === "income") {
    const { data, error } = await svc
      .from("income_reports")
      .select("id, source, status, period_start, period_end, line_count, total_amount, reviewed_at, created_at")
      .eq("teacher_id", grant.teacherId)
      .order("created_at", { ascending: false })
      .limit(PAGE_LIMIT);
    if (error) throw new Error("support_view_failed");
    count = data.length;
    body = (
      <div className="card">
        {count === 0 && <p className="muted">אין דוחות.</p>}
        {(data ?? []).map((r) => (
          <div className="row" key={r.id}>
            <span>
              {SOURCE_HE[r.source as keyof typeof SOURCE_HE] ?? "פורמט לא מזוהה"} · {r.period_start ? `${fmtDay(r.period_start)} עד ${fmtDay(r.period_end)}` : "ללא תקופה"} · {r.line_count} שורות
            </span>
            <span>
              {fmtMoney(r.total_amount)} <span className="muted">{reportBadge(r).text}</span>
            </span>
          </div>
        ))}
        <p className="muted">שורות, שמות ות"ז של תלמידים לא מוצגים כאן.</p>
      </div>
    );
  } else {
    const { data, error } = await svc
      .from("accountant_packages")
      .select("id, period_start, period_end, status, income_docs, expense_docs, missing_docs, sent_at, created_at")
      .eq("teacher_id", grant.teacherId)
      .order("created_at", { ascending: false })
      .limit(PAGE_LIMIT);
    if (error) throw new Error("support_view_failed");
    count = data.length;
    body = (
      <div className="card">
        {count === 0 && <p className="muted">אין חבילות.</p>}
        {(data ?? []).map((p) => (
          <div className="row" key={p.id}>
            <span>{fmtDay(p.period_start)} עד {fmtDay(p.period_end)}</span>
            <span className="muted">
              {PACKAGE_STATUS_HE[p.status] ?? p.status} · הכנסה {p.income_docs}, הוצאה {p.expense_docs}, חסרים {p.missing_docs}
            </span>
          </div>
        ))}
        <p className="muted">הקבצים עצמם והמייל של רואה החשבון לא מוצגים.</p>
      </div>
    );
  }

  await audit("support.viewed", grant.teacherId, adminId, { grant_id: id, scope, month: validMonth, count });

  return (
    <main>
      <TestBanner />
      <h1>{SCOPE_HE[scope as Scope]}</h1>
      <p className="notice">קריאה בלבד. הצפייה הזו נרשמה ביומן של המורה.</p>
      {body}
      <Link className="btn secondary" href={`/admin/support/${id}`}>חזרה</Link>
    </main>
  );
}
