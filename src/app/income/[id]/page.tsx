import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlphaVatConfirmed, AlphaVatQuestion } from "@/components/AlphaVat";
import { ConfirmDelete, KEEP_BY_LAW } from "@/components/ConfirmDelete";
import { TestBanner } from "@/components/TestBanner";
import type { CheckResult } from "@/lib/income/checks";
import { decryptLineNames } from "@/lib/income/ingest";
import { checkMessage, reportBadge, SOURCE_HE } from "@/lib/income/messages";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { deleteReport, markReviewed, setLineCounted } from "./actions";

export const metadata = { title: "דוח הכנסות" };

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

const ERR_HE: Record<string, string> = {
  save: "השינוי לא נשמר. אפשר לנסות שוב.",
  delete: "המחיקה לא הצליחה, והדוח עוד כאן. אפשר לנסות שוב.",
};

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" }) : "");
const fmtMoney = (n: number | string | null) =>
  n === null ? "" : Number(n).toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ already?: string; e?: string }>;
}) {
  const { id } = await params;
  const { already, e } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const teacherId = claims?.claims?.sub;
  if (!teacherId) redirect("/login");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const { data: r, error: readErr } = await supabase.from("income_reports").select("*").eq("id", id).maybeSingle();
  if (readErr) throw new Error("income_read_failed");
  if (!r) notFound();
  const checks = r.checks as { stops: CheckResult[]; warnings: CheckResult[]; info: CheckResult[] };

  const { data: flagged, error: flaggedErr } = await supabase
    .from("income_lines")
    .select("position, row_number, doc_number, doc_date, amount, is_credit, flags, counted, customer_name_enc")
    .eq("report_id", id)
    .neq("flags", "{}")
    .order("position");
  if (flaggedErr) throw new Error("income_lines_read_failed");
  const names = flagged?.length ? await decryptLineNames(teacherId, id, flagged) : new Map<number, string>();

  const counted = await selectAll<{ amount: string | number }>(() => supabase.from("income_lines").select("id, amount", { count: "exact" }).eq("report_id", id).eq("counted", true));
  const countedTotal = counted.reduce((s, l) => s + Math.round(Number(l.amount) * 100), 0) / 100;

  let alphaVat: boolean | null = null;
  if (r.source === "alpha_drive" && r.status !== "rejected") {
    const { data: prof, error: profErr } = await supabase.from("teacher_profiles").select("alpha_vat_included_at").eq("user_id", teacherId).maybeSingle();
    if (profErr) throw new Error("profile_read_failed");
    if (prof) alphaVat = prof.alpha_vat_included_at !== null;
  }

  const deleteThis = deleteReport.bind(null, id);
  const reviewed = markReviewed.bind(null, id);

  return (
    <main>
      <TestBanner />
      <h1>{r.source ? `דוח ${SOURCE_HE[r.source as keyof typeof SOURCE_HE]}` : "קובץ לא מזוהה"}</h1>
      {already && <p className="notice" role="status">הקובץ הזה כבר הועלה, אז לא קלטנו אותו שוב.</p>}
      <p>
        <span className={reportBadge(r).className}>{reportBadge(r).text}</span>
      </p>
      {e && <p className="error" role="alert">{ERR_HE[e] ?? ERR_HE.save}</p>}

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
          <div className="row"><span>סה&quot;כ בדוח</span><strong className="amount">{fmtMoney(r.total_amount)} ₪</strong></div>
          {r.total_vat !== null && <div className="row"><span>מתוכו מע&quot;מ</span><strong className="amount">{fmtMoney(r.total_vat)} ₪</strong></div>}
          <div className="row"><span>נספר בחבילה לרואה החשבון</span><strong className="amount">{fmtMoney(countedTotal)} ₪</strong></div>
          {r.period_start && <Link className="btn link" href={`/accountant?start=${r.period_start.slice(0, 7)}-01`}>לחבילה של התקופה הזו</Link>}
        </div>
      )}

      {alphaVat === false && <AlphaVatQuestion />}
      {alphaVat === true && <AlphaVatConfirmed />}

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
        {!checks.warnings.some((c) => c.code === "no_summary_row") && <p className="ok">✓ הסכום של כל השורות מתאים לשורת הסיכום.</p>}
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

      <ConfirmDelete
        label={r.status === "rejected" ? "מחיקת הקובץ" : "מחיקת הדוח"}
        warning={r.status === "rejected" ? "הקובץ יימחק ואי אפשר לשחזר אותו." : `הדוח וכל השורות שלו יימחקו, והסכומים שלהם לא ייספרו יותר. ${KEEP_BY_LAW}`}
      >
        <form action={deleteThis}>
          <button className="btn danger-solid" type="submit">כן, למחוק</button>
        </form>
      </ConfirmDelete>
      <Link className="btn link" href="/income">לכל הדוחות</Link>
    </main>
  );
}
