import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { israelToday, monthLabel } from "@/lib/accountant/period";
import { CATEGORY_HE } from "@/lib/accountant/workbook";
import { summarize, type ExpenseInput, type IncomeLineInput } from "@/lib/accountant/summary";
import { addMonths } from "@/lib/digest/compute";
import { fmtMoney, signedInTeacher } from "@/lib/expenses/view";
import { buildMonthlyReport, type Change } from "@/lib/report/monthly";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";

const ag = (n: number) => `${fmtMoney(n / 100)} ₪`;

function Delta({ c, goodWhenUp }: { c: Change; goodWhenUp: boolean }) {
  if (c.diff === null) return <span className="muted">אין חודש קודם להשוואה</span>;
  if (c.diff === 0) return <span className="muted">בלי שינוי מהחודש הקודם</span>;
  const up = c.diff > 0;
  const good = up === goodWhenUp;
  return (
    <span className={good ? "ok" : "warn"}>
      {up ? "עלייה" : "ירידה"} של {ag(Math.abs(c.diff))}
      {c.pct !== null ? ` (${Math.abs(c.pct)}%)` : ""} מהחודש הקודם
    </span>
  );
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams;
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");

  const today = israelToday();
  const thisMonth = `${today.slice(0, 7)}-01`;
  const options = [0, 1, 2, 3, 4, 5].map((n) => addMonths(thisMonth, -n));
  // Default: the month that just ended (the current one is still filling up).
  const month = options.includes(sp.month ?? "") ? sp.month! : options[1];
  const prevMonth = addMonths(month, -1);
  const nextAfter = addMonths(month, 1);

  const supabase = await createClient(); // Row Level Security: only this teacher's rows
  const [lines, pages, { count: open }] = await Promise.all([
    selectAll<IncomeLineInput>(() => supabase.from("income_lines").select("id, doc_date, amount, vat, amount_before_vat, counted", { count: "exact" }).gte("doc_date", prevMonth).lt("doc_date", nextAfter)),
    selectAll<ExpenseInput>(() => supabase.from("expense_pages").select("id, month, category, total_amount, vat_amount, counted", { count: "exact" }).in("month", [prevMonth, month])),
    supabase.from("expense_pages").select("id", { count: "exact", head: true }).eq("month", month).in("status", ["pending", "processing", "unreadable", "possible_duplicate"]),
  ]);
  const s = summarize([prevMonth, month], lines, pages);
  const r = buildMonthlyReport(s.months[1], s.months[0]);
  const inProgress = month === thisMonth;

  return (
    <main>
      <TestBanner />
      <h1>איך העסק שלי</h1>
      <nav className="card" aria-label="חודש">
        {options.map((m) => (
          <div className="row" key={m}>
            <Link href={`/report?month=${m}`}>{monthLabel(m)}</Link>
            <span className="muted">{m === month ? "נבחר" : m === thisMonth ? "עוד לא הסתיים" : ""}</span>
          </div>
        ))}
      </nav>

      <h2>{monthLabel(month)}</h2>
      {inProgress && <p className="notice">החודש עוד לא הסתיים, והמספרים יעלו עד סופו.</p>}
      {!!open && <p className="warn">{open} עמודי הוצאות של החודש עוד לא נספרו (לא נקראו, או מחכים להחלטה). <Link href="/expenses">להוצאות</Link></p>}

      {r.empty ? (
        <p className="muted">עוד לא נקלטו הכנסות או הוצאות בחודש הזה.</p>
      ) : (
        <>
          <div className="card">
            <div className="row"><span>הכנסות (לפני מע"מ), {r.income.count} מסמכים</span><strong>{ag(r.income.beforeVat)}</strong></div>
            {r.vsPrevious && <div><Delta c={r.vsPrevious.income} goodWhenUp /></div>}
            <hr />
            <div className="row"><span>הוצאות (לפני מע"מ), {r.expenses.count} מסמכים</span><strong>{ag(r.expenses.beforeVat)}</strong></div>
            {r.vsPrevious && <div><Delta c={r.vsPrevious.expenses} goodWhenUp={false} /></div>}
            <hr />
            <div className="row"><span>הפרש (הכנסות פחות הוצאות)</span><strong>{ag(r.profit)}</strong></div>
            {r.vsPrevious && <div><Delta c={r.vsPrevious.profit} goodWhenUp /></div>}
          </div>

          {r.categories.length > 0 && (
            <div className="card">
              <h3>הוצאות לפי סוג</h3>
              {r.categories.map((c) => (
                <div className="row" key={c.category}>
                  <span>{CATEGORY_HE[c.category]}{c.share !== null ? ` (${c.share}%)` : ""}</span>
                  <span>
                    {ag(c.beforeVat)}
                    {c.diff !== null && c.diff !== 0 && <span className="muted"> ({c.diff > 0 ? "+" : "-"}{ag(Math.abs(c.diff))})</span>}
                  </span>
                </div>
              ))}
              {r.biggestExpenseChange && (
                <p className="muted">
                  השינוי הגדול ביותר מהחודש הקודם: {CATEGORY_HE[r.biggestExpenseChange.category]}, {r.biggestExpenseChange.diff > 0 ? "עלייה" : "ירידה"} של {ag(Math.abs(r.biggestExpenseChange.diff))}.
                </p>
              )}
            </div>
          )}
        </>
      )}
      <p className="muted">
        המספרים לפי המסמכים שנקלטו בלבד, לפני מע"מ. זה לא רווח לצורכי מס ולא ייעוץ מס, והפרש חיובי לא לוקח בחשבון הוצאות שלא נקלטו.
      </p>
      <Link className="btn secondary" href="/home">חזרה</Link>
    </main>
  );
}
