import Link from "next/link";
import { redirect } from "next/navigation";
import { AlphaVatQuestion } from "@/components/AlphaVat";
import { SubmitButton } from "@/components/SubmitButton";
import { TestBanner } from "@/components/TestBanner";
import { markFiled } from "@/app/deadlines/actions";
import { israelToday, monthLabel, periodContaining, periodLabel } from "@/lib/accountant/period";
import { CATEGORIES } from "@/lib/accountant/summary";
import { addMonths } from "@/lib/digest/compute";
import { CATEGORY_HE } from "@/lib/expenses/messages";
import { fmtDay, fmtMoney, signedInTeacher } from "@/lib/expenses/view";
import { qty } from "@/lib/he";
import { deadlineTitle, dueText, isOpen } from "@/lib/tax/deadlines";
import { loadDeadlines } from "@/lib/tax/load";
import { loadVatReport, type LoadedVat } from "@/lib/tax/load-vat";
import { ASK_HE, SHARE_HE, VAT_FORM, VAT_SHARES, WHY_HE, type Blocker } from "@/lib/tax/vat-report";
import { CopyButton } from "./CopyButton";
import { saveShares } from "./actions";

export const metadata = { title: "דוח המע\"מ שלי" };

const VAT_SITE = "https://www.gov.il/he/service/reporting-or-payment-of-vat-reports";
const ils = (n: number) => `${n.toLocaleString("he-IL")}\u00a0₪`;

function BlockerLine({ b }: { b: Blocker }) {
  switch (b.code) {
    case "not_over": return <li>התקופה עוד לא הסתיימה.</li>;
    case "detailed_unknown": return <li>עוד לא סימנת אם את/ה מגיש/ה דוח מפורט. <Link href="/profile">עדכון בפרופיל</Link></li>;
    case "income_review": return <li>{qty(b.count, "דוח הכנסות אחד מחכה לאישור שלך", "דוחות הכנסות מחכים לאישור שלך")}. <Link href="/income">לדוחות</Link></li>;
    case "alpha_vat": return <li>צריך לענות על השאלה על אלפא דרייב, למטה.</li>;
    case "income_vat_unknown": return <li>{qty(b.count, "מסמך הכנסה אחד", "מסמכי הכנסה")} בלי מע&quot;מ ידוע. <Link href="/income">לדוחות</Link></li>;
    case "income_without_vat": return <li>{qty(b.count, "מסמך הכנסה אחד", "מסמכי הכנסה")} עם מע&quot;מ אפס. האפליקציה לא מכינה דוח עם הכנסות כאלה. כדאי לשאול רואה חשבון או יועץ מס.</li>;
    case "expenses": return <li>{qty(b.count, "מסמך הוצאה אחד צריך תשובה", "מסמכי הוצאה צריכים תשובה")}, למטה.</li>;
  }
}

function Expenses({ data }: { data: LoadedVat }) {
  const rows = data.report.expenses.map((e) => ({ ...e, info: data.info.get(e.id)! }));
  if (!rows.length) return <p className="muted">אין הוצאות בתקופה הזו.</p>;
  const ask = rows.filter((r) => "ask" in r.judged);
  const done = rows.filter((r) => "claim" in r.judged);
  const line = (r: (typeof rows)[number]) => (
    <div className="line" key={r.id}>
      <div className="row" style={{ border: 0, padding: 0 }}>
        <Link href={`/expenses/page/${r.id}`}>{r.info.vendor ?? "מסמך הוצאה"}, {r.info.docDate ? fmtDay(r.info.docDate) : monthLabel(r.info.month)}</Link>
        {"claim" in r.judged && <strong className="amount">{fmtMoney(r.judged.claim / 100)} ₪</strong>}
      </div>
      <p className={"ask" in r.judged ? "warn" : "muted"} style={{ margin: 0 }}>
        {"ask" in r.judged ? ASK_HE[r.judged.ask] : [r.isEquipment ? "ציוד" : "", r.info.vat !== null && Number(r.info.vat) !== 0 ? `מע"מ במסמך: ${fmtMoney(r.info.vat)} ₪` : "", r.judged.why ? WHY_HE[r.judged.why] : ""].filter(Boolean).join(". ")}
      </p>
    </div>
  );
  return (
    <>
      {ask.length > 0 && <div className="card"><h2>צריך תשובה</h2>{ask.map(line)}</div>}
      {done.length > 0 && <details className="card" open><summary>כמה מע&quot;מ נוכה מכל הוצאה</summary>{done.map(line)}</details>}
    </>
  );
}

export default async function VatPage({ searchParams }: { searchParams: Promise<{ month?: string; error?: string }> }) {
  const sp = await searchParams;
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const today = israelToday();
  const thisMonth = today.slice(0, 7);
  // Without a choice: the last month that is over.
  const asked = /^20\d{2}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") && sp.month! <= thisMonth ? sp.month! : null;
  const month = asked ?? addMonths(`${thisMonth}-01`, -1).slice(0, 7);
  const [data, deadlines] = await Promise.all([loadVatReport(teacherId, month), loadDeadlines(teacherId)]);
  if (!data) redirect("/profile");

  const { report, period, filed, advance } = data;
  const ready = report.blockers.length === 0;
  const length = period.months.length;
  const options = [0, 1, 2, 3].map((n) => {
    const m = addMonths(`${thisMonth}-01`, -n * length);
    return periodContaining(Number(m.slice(0, 4)), Number(m.slice(5, 7)), length);
  });
  const deadline = deadlines?.deadlines.find((d) => d.kind === "vat" && d.periodEnd === period.end);
  const canMark = ready && deadline && isOpen(deadline, today) && data.detailed === "no";
  const changed = filed?.figures ? VAT_FORM.some((f) => filed.figures![f.key] !== report.figures[f.key]) : false;

  return (
    <main>
      <TestBanner />
      <h1>דוח המע&quot;מ שלי</h1>
      {sp.error && <p className="error" role="alert">השמירה לא הצליחה. נסה/י שוב בעוד רגע.</p>}
      <nav className="card" aria-label="תקופה">
        {options.map((o) => (
          <div className="row" key={o.end}>
            <Link href={`/vat?month=${o.end.slice(0, 7) > thisMonth ? thisMonth : o.end.slice(0, 7)}`}>{periodLabel(o)}</Link>
            <span className="muted">{o.end === period.end ? "נבחרה" : o.end >= today ? "עוד לא הסתיימה" : ""}</span>
          </div>
        ))}
      </nav>
      <h2>{periodLabel(period)}</h2>

      {filed && (
        <div className="notice" role="status">
          סימנת שהדוח הוגש.
          {filed.figures && <> אז נרשם: {filed.figures.net >= 0 ? "לתשלום" : "להחזר"} {ils(Math.abs(filed.figures.net))}{filed.figures.confirmation ? `, מספר אישור ${filed.figures.confirmation}` : ""}.</>}
          {changed && <strong> מאז השתנו מסמכים, והמספרים כאן שונים ממה שהוגש. ייתכן שצריך דוח מתקן.</strong>}
        </div>
      )}

      {!ready && (
        <div className="card">
          <h2>הדוח עוד לא מוכן</h2>
          <p className="muted">המספרים יופיעו אחרי שהכול יהיה ברור. אנחנו לא מנחשים.</p>
          <ul>{report.blockers.map((b) => <BlockerLine key={b.code} b={b} />)}</ul>
        </div>
      )}

      {ready && (
        <div className="card">
          <h2>המספרים לדוח</h2>
          {(data.gaps.months.length > 0 || data.gaps.until) && (
            <div className="banner" role="note">
              <strong>לבדוק לפני שמגישים:</strong>{" "}
              {data.gaps.months.length > 0 && <>אין הכנסות מ{data.gaps.months.map(monthLabel).join(" ומ")}. </>}
              {data.gaps.until && <>דוחות ההכנסות שנקלטו מגיעים רק עד {fmtDay(data.gaps.until)}. </>}
              אם היו שיעורים בזמן הזה, חסר דוח הכנסות והמספרים נמוכים מדי. <Link href="/income">להעלאת דוח</Link>
            </div>
          )}
          {data.detailed === "yes" && <p className="warn">סימנת שאת/ה מגיש/ה דוח מפורט. קובץ לדוח מפורט עוד לא נבנה, והמספרים כאן הם לבדיקה בלבד.</p>}
          {VAT_FORM.map((f) => (
            <div className="row" key={f.key} style={{ alignItems: "center" }}>
              <span>{f.label}</span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <strong className="amount">{ils(report.figures[f.key])}</strong>
                <CopyButton value={String(report.figures[f.key])} label={f.label} />
              </span>
            </div>
          ))}
          <div className="row" style={{ alignItems: "center" }}>
            <strong>{report.figures.net >= 0 ? "סכום לתשלום" : "סכום להחזר"}</strong>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <strong className="amount">{ils(Math.abs(report.figures.net))}</strong>
              <CopyButton value={String(Math.abs(report.figures.net))} label="סכום" />
            </span>
          </div>
          <p className="muted">
            לפי {qty(report.incomeDocs, "מסמך הכנסה אחד", "מסמכי הכנסה")} ו-{qty(report.expenses.length, "מסמך הוצאה אחד", "מסמכי הוצאה")}. כל מספר מעוגל לשקל שלם, והסכום הסופי הוא המע&quot;מ על העסקאות פחות שתי שורות התשומות.
          </p>

          {deadline && !filed && <p className="muted">{deadlineTitle(deadline)}: {dueText(deadline.due, today)}.</p>}
          <a className="btn secondary" href={VAT_SITE} target="_blank" rel="noreferrer">לאתר רשות המסים</a>
          {canMark && (
            <form action={markFiled}>
              <input type="hidden" name="kind" value="vat" />
              <input type="hidden" name="periodEnd" value={period.end} />
              <label htmlFor="confirmation">מספר אישור מהאתר (לא חובה)</label>
              <input id="confirmation" name="confirmation" inputMode="numeric" dir="ltr" maxLength={20} pattern="[0-9]*" />
              <SubmitButton pendingText="שומר...">הגשתי את הדוח</SubmitButton>
            </form>
          )}
          <p className="muted">האפליקציה לא מגישה במקומך.</p>
        </div>
      )}

      {advance && (
        <div className="card">
          <h2>מקדמה למס הכנסה, {periodLabel(advance.period)}</h2>
          {advance.blocked ? (
            <p className="warn">עוד לא מוכן: התקופה לא הסתיימה, או שיש הכנסות שצריך לברר.</p>
          ) : (
            <>
              <div className="row"><span>הכנסות לפני מע&quot;מ</span><strong className="amount">{ils(advance.turnover)}</strong></div>
              <div className="row"><span>האחוז שלך, מהפרופיל</span><strong className="amount">{advance.rate}%</strong></div>
              <div className="row"><span>המקדמה</span><strong className="amount">{ils(advance.advance)}</strong></div>
            </>
          )}
          <p className="muted">אם ניכו לך מס במקור, מזינים אותו באתר והוא מקטין את התשלום. אם האחוז השתנה, מעדכנים ב<Link href="/profile">פרופיל</Link>.</p>
        </div>
      )}

      {report.blockers.some((b) => b.code === "alpha_vat") && <AlphaVatQuestion />}
      <Expenses data={data} />

      <details className="card" open={report.expenses.some((e) => "ask" in e.judged && e.judged.ask === "share")}>
        <summary>כמה מע&quot;מ לנכות מכל סוג הוצאה</summary>
        <p className="muted">עונים פעם אחת. להוצאה אחת שונה אפשר לענות בדף שלה. &quot;שני שלישים&quot; ו&quot;רבע&quot; מיועדים למי שלא יכול לקבוע את החלק המדויק. לא בטוחים? כדאי לשאול רואה חשבון או יועץ מס.</p>
        <form action={saveShares.bind(null, period.end.slice(0, 7) > thisMonth ? thisMonth : period.end.slice(0, 7))}>
          {CATEGORIES.map((c) => (
            <div key={c}>
              <label htmlFor={c}>{CATEGORY_HE[c]}</label>
              <select id={c} name={c} defaultValue={data.shares[c] ?? ""}>
                <option value="">עוד לא עניתי</option>
                {VAT_SHARES.map((s) => <option key={s} value={s}>{SHARE_HE[s]}</option>)}
              </select>
            </div>
          ))}
          <SubmitButton pendingText="שומר...">שמירה</SubmitButton>
        </form>
      </details>

      <div className="card">
        <h2>מה לא כלול</h2>
        <p className="muted">קניית רכב, הכנסות פטורות או בשיעור אפס, הכנסות שלא נקלטו מדוח, וחשבוניות של תקופה קודמת שלא נוכו בזמן. אם יש לך משהו מאלה, צריך להוסיף אותו לבד או לשאול רואה חשבון או יועץ מס.</p>
      </div>
      <Link className="btn link" href="/deadlines">למועדי הדיווח</Link>
      <Link className="btn link" href="/money">חזרה</Link>
    </main>
  );
}
