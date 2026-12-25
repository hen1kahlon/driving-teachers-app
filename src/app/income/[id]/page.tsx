import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import type { CheckResult } from "@/lib/income/checks";
import { decryptLineNames } from "@/lib/income/ingest";
import { checkMessage, SOURCE_HE, STATUS_HE } from "@/lib/income/messages";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { deleteReport, markReviewed, setLineCounted } from "./actions";

const FLAG_HE: Record<string, string> = {
  credit: "זיכוי",
  possible_duplicate: "כפילות אפשרית",
  duplicate_doc_number: "מספר מסמך כפול",
  already_imported: "נקלט כבר",
  doc_number_out_of_order: "מספר לא לפי הסדר",
  date_out_of_period: "מחוץ לתקופה",
  row_vat_mismatch: 'מע"מ לא מסתדר',
  paid_differs_from_invoice: "שולם שונה מהחשבונית",
};

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" }) : "");
const fmtMoney = (n: number | string | null) =>
  n === null ? "" : Number(n).toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ already?: string }>;
}) {
  const { id } = await params;
  const { already } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const teacherId = claims?.claims?.sub;
  if (!teacherId) redirect("/login");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const { data: r } = await supabase.from("income_reports").select("*").eq("id", id).maybeSingle();
  if (!r) notFound();
  const checks = r.checks as { stops: CheckResult[]; warnings: CheckResult[]; info: CheckResult[] };

  const { data: flagged } = await supabase
    .from("income_lines")
    .select("position, row_number, doc_number, doc_date, amount, is_credit, flags, counted, customer_name_enc")
    .eq("report_id", id)
    .neq("flags", "{}")
    .order("position");
  const names = flagged?.length ? await decryptLineNames(teacherId, id, flagged) : new Map<number, string>();

  const counted = await selectAll<{ amount: string | number }>(() => supabase.from("income_lines").select("id, amount", { count: "exact" }).eq("report_id", id).eq("counted", true));
  const countedTotal = counted.reduce((s, l) => s + Math.round(Number(l.amount) * 100), 0) / 100;

  const deleteThis = deleteReport.bind(null, id);
  const reviewed = markReviewed.bind(null, id);

  return (
    <main>
      <TestBanner />
      <h1>{r.source ? `דוח ${SOURCE_HE[r.source as keyof typeof SOURCE_HE]}` : "קובץ לא מזוהה"}</h1>
      {already && <p className="notice" role="status">הקובץ הזה כבר הועלה, אז לא קלטנו אותו שוב.</p>}
      <p>
        <span className={`badge ${r.status}`}>{STATUS_HE[r.status as keyof typeof STATUS_HE]}</span>
      </p>

      {r.status !== "rejected" && (
        <div className="card">
          {r.period_start && (
            <div className="row">
              <span>תקופה</span>
              <strong>
                {fmtDate(r.period_start)} עד {fmtDate(r.period_end)}
              </strong>
            </div>
          )}
          <div className="row"><span>שורות</span><strong>{r.line_count}</strong></div>
          <div className="row"><span>סה&quot;כ בדוח</span><strong>{fmtMoney(r.total_amount)} ₪</strong></div>
          {r.total_vat !== null && <div className="row"><span>מתוכו מע&quot;מ</span><strong>{fmtMoney(r.total_vat)} ₪</strong></div>}
          <div className="row"><span>נספר בחבילה לרואה החשבון</span><strong>{fmtMoney(countedTotal)} ₪</strong></div>
        </div>
      )}

      {checks.stops.length > 0 && (
        <div className="card">
          <h2>למה לא קלטנו</h2>
          {checks.stops.map((c, i) => <p key={i} className="error">{checkMessage(c)}</p>)}
          <p className="muted">הקובץ שמור אצלך מוצפן. אפשר למחוק אותו, או להפיק את הדוח שוב בתוכנה ולהעלות.</p>
        </div>
      )}

      {r.status !== "rejected" && (
      <div className="card">
        <h2>בדיקות</h2>
        {r.status !== "rejected" && <p className="ok">✓ הסכום של כל השורות מתאים לשורת הסיכום.</p>}
        {checks.warnings.map((c, i) => <p key={i} className="warn">⚠ {checkMessage(c)}</p>)}
        {checks.info.map((c, i) => <p key={i} className="muted">ℹ {checkMessage(c)}</p>)}
        {r.status === "accepted" && checks.info.length === 0 && <p className="muted">אין מה לבדוק.</p>}
      </div>
      )}

      {!!flagged?.length && (
        <div className="card">
          <h2>שורות לתשומת לב</h2>
          <p className="muted">אם זו באמת כפילות, אפשר להוריד את השורה מהספירה.</p>
          {flagged.map((l) => (
            <div key={l.position} className="line">
              <div className="row">
                <span>
                  שורה {l.position} · {fmtDate(l.doc_date)} · {names.get(l.position)}
                </span>
                <strong className="amount">{fmtMoney(l.amount)} ₪</strong>
              </div>
              <div className="row">
                <span className="muted">
                  מסמך {l.doc_number}
                  {(l.flags as string[])
                    .map((f) => FLAG_HE[f])
                    .filter(Boolean)
                    .map((t) => ` · ${t}`)
                    .join("")}
                </span>
                {!l.is_credit && (
                  <form action={setLineCounted.bind(null, id, l.position, !l.counted)}>
                    <button className="btn link small" type="submit">
                      {l.counted ? "לא לספור" : "לספור"}
                    </button>
                  </form>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {r.status === "needs_review" && !r.reviewed_at && (
        <form action={reviewed}>
          <button className="btn" type="submit">בדקתי, הכול בסדר</button>
        </form>
      )}
      {r.reviewed_at && <p className="ok">בדקת את הדוח ב-{fmtDate(r.reviewed_at)}.</p>}

      <form action={deleteThis}>
        <button className="btn secondary danger" type="submit">{r.status === "rejected" ? "מחיקת הקובץ" : "מחיקת הדוח"}</button>
      </form>
      <Link className="btn link" href="/income">לכל הדוחות</Link>
    </main>
  );
}
