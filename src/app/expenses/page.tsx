import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { CATEGORY_HE, MONTH_HE, PAGE_STATUS_HE } from "@/lib/expenses/messages";
import { qty } from "@/lib/he";
import { getOcrSetup } from "@/lib/expenses/ocr/provider";
import { getOcrUsage } from "@/lib/expenses/usage";
import { PAGE_COLUMNS, fmtDay, fmtMoney, signedInTeacher, toViews, type PageRow } from "@/lib/expenses/view";
import { getRealTeachersOpen } from "@/lib/settings";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { UploadExpenses } from "./UploadExpenses";

export const metadata = { title: "הוצאות" };

type FolderRow = { month: string; status: string; total_amount: string | number | null; vat_amount: string | number | null };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();

  const [usage, realOpen, pages, { data: toReview, error: reviewErr }] = await Promise.all([
    getOcrUsage(teacherId),
    getRealTeachersOpen(),
    selectAll<FolderRow>(() => supabase.from("expense_pages").select("id, month, status, total_amount, vat_amount", { count: "exact" })),
    supabase.from("expense_pages").select(PAGE_COLUMNS).in("status", ["unreadable", "possible_duplicate"]).order("created_at", { ascending: false }).order("page_index"),
  ]);
  if (reviewErr) throw new Error("expenses_read_failed"); // not "nothing to approve"
  const ocrReady = Boolean(getOcrSetup(realOpen).provider);
  const waiting = pages.filter((p) => p.status === "pending" || p.status === "processing").length;
  const review = await toViews(teacherId, (toReview ?? []) as PageRow[]);

  // Month folders
  const months = new Map<string, { count: number; total: number; vat: number; open: number }>();
  for (const p of pages) {
    const m = months.get(p.month) ?? { count: 0, total: 0, vat: 0, open: 0 };
    if (p.status === "accepted") {
      m.count += 1;
      m.total += Number(p.total_amount ?? 0);
      m.vat += Number(p.vat_amount ?? 0);
    } else if (p.status !== "duplicate") m.open += 1;
    months.set(p.month, m);
  }
  const monthList = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const pct = Math.min(100, Math.round((usage.used / usage.cap) * 100));

  return (
    <main>
      <TestBanner />
      <h1>הוצאות</h1>
      <p className="muted">מעלים קבלות וחשבוניות, ואנחנו קוראים כל עמוד, מסווגים ומשייכים לחודש. צריך לאשר רק עמוד שלא הצלחנו לקרוא, או כפילות אפשרית.</p>
      {deleted && <p className="ok" role="status">העמוד נמחק.</p>}

      <div className="card">
        <div className="row">
          <span>קריאה אוטומטית החודש</span>
          <strong>
            {usage.used} מתוך {usage.cap} עמודים
          </strong>
        </div>
        <div className="meter" aria-hidden="true">
          <span style={{ width: `${pct}%` }} className={usage.used >= usage.alertAt ? "high" : ""} />
        </div>
        {usage.used >= usage.cap ? (
          <p className="error">הגעת לתקרה החודשית. עמודים חדשים נשמרים וימתינו לחודש הבא.</p>
        ) : usage.used >= usage.alertAt ? (
          <p className="warn">התקרבת לתקרה: {usage.cap - usage.used === 1 ? "נשאר עמוד אחד" : `נשארו ${usage.cap - usage.used} עמודים`} החודש.</p>
        ) : null}
        {!ocrReady && <p className="notice">הקריאה האוטומטית עוד לא הופעלה. הקבצים נשמרים וימתינו לה. בינתיים אפשר לפתוח עמוד ולהקליד את הפרטים.</p>}
      </div>

      <Link className="btn" href="/expenses/scan">צילום קבלה</Link>
      <UploadExpenses waiting={waiting} ocrReady={ocrReady} />
      {waiting > 0 && <p className="muted">{waiting === 1 ? "עמוד אחד שמור וממתין" : `${waiting} עמודים שמורים וממתינים`} לקריאה.</p>}

      <h2>ממתין לאישורך {review.length > 0 && <span className="badge needs_review">{review.length}</span>}</h2>
      {!review.length && <p className="muted">אין כרגע מה לאשר.</p>}
      {review.map((p) => (
        <Link key={p.id} href={`/expenses/page/${p.id}`} className="card report-row review-row">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/expenses/page/${p.id}/image`} alt="" className="thumb" />
          <div>
            <span className={`badge ${p.status === "unreadable" ? "rejected" : "needs_review"}`}>{PAGE_STATUS_HE[p.status]}</span>
            <p>
              {p.status === "unreadable"
                ? "לא הצלחנו לקרוא את העמוד"
                : `${p.vendor ?? "ספק"}, ${fmtDay(p.doc_date)}, ${fmtMoney(p.total_amount)} ₪`}
            </p>
          </div>
        </Link>
      ))}

      <h2>לפי חודש</h2>
      {!monthList.length && <p className="muted">עוד לא הועלו הוצאות.</p>}
      {monthList.map(([month, m]) => (
        <Link key={month} href={`/expenses/month/${month.slice(0, 7)}`} className="card report-row">
          <div className="row">
            <strong>{MONTH_HE(month)}</strong>
            <span className="amount">{fmtMoney(m.total)} ₪</span>
          </div>
          <p className="muted">
            {qty(m.count, "הוצאה אחת", "הוצאות")}, מע"מ <span className="amount">{fmtMoney(m.vat)} ₪</span>
            {m.open > 0 && <span className="warn">. {qty(m.open, "עמוד אחד עוד לא נקלט", "עמודים עוד לא נקלטו")}</span>}
          </p>
        </Link>
      ))}

      <details className="card">
        <summary>איך מעבירים קבלות מהטלפון?</summary>
        <p><strong>צילום ישיר:</strong> "צילום קבלה" פותח את המצלמה, בכל טלפון. מצלמים קבלה אחרי קבלה, ואנחנו מוצאים את הדף, מיישרים ומנקים צללים. הצילום המקורי נשמר גם הוא.</p>
        <p><strong>אייפון:</strong> לוחצים "העלאת קבלות וחשבוניות" ובוחרים "ספריית תמונות" (אפשר כמה תמונות יחד) או "בחירת קובץ". מ-CamScanner: "שתף", "שמירה בקבצים", ואז בוחרים את הקובץ כאן.</p>
        <p><strong>אנדרואיד:</strong> אותו כפתור, ובוחרים תמונות או קובץ. מ-CamScanner אפשר לשמור את ה-PDF ולבחור אותו כאן.</p>
        <p className="muted">קבלה במייל תיפתח כשיהיה דומיין.</p>
        <p className="muted">סיווג: {Object.values(CATEGORY_HE).join(", ")}.</p>
      </details>
      <Link className="btn link" href="/money">חזרה</Link>
    </main>
  );
}
