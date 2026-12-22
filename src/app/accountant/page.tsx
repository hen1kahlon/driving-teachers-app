import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { israelToday, lastCompletedPeriod, monthLabel, periodContaining, periodLabel } from "@/lib/accountant/period";
import { mailConfigured } from "@/lib/accountant/send";
import { MAX_EMAIL_BYTES, attentionCount, loadPreview } from "@/lib/accountant/service";
import { fmtMoney, signedInTeacher } from "@/lib/expenses/view";
import { createClient } from "@/lib/supabase/server";
import { decryptFields } from "@/lib/teacher-secrets";
import { approvePackage, sendPackage } from "./actions";

const ERRORS: Record<string, string> = {
  no_accountant: "לא שמור מייל של רואה החשבון. אפשר להוסיף בעריכת הפרופיל.",
  not_configured: "שליחת מייל עוד לא הופעלה. אפשר להוריד את החבילה ולשלוח בעצמך.",
  too_large: "החבילה גדולה מדי למייל. אפשר להוריד אותה ולשלוח בעצמך, או להפיק חבילה לתקופה קצרה יותר.",
  provider_error: "השליחה נכשלה. החבילה שמורה, אפשר לנסות שוב או להוריד ולשלוח בעצמך.",
};

const agorot = (n: number) => fmtMoney(n / 100);

export default async function AccountantPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string; approved?: string; sent?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("teacher_profiles")
    .select("report_period_months, accountant_name_enc, accountant_email_enc")
    .eq("user_id", teacherId)
    .maybeSingle();
  if (!profile) redirect("/onboarding");

  const length = profile.report_period_months;
  const today = israelToday();
  const last = lastCompletedPeriod(today, length);
  const current = periodContaining(Number(today.slice(0, 4)), Number(today.slice(5, 7)), length);
  const previous = lastCompletedPeriod(last.start, length);
  const options = [last, previous, current];
  const chosen = options.find((p) => p.start === sp.start) ?? last;

  const [preview, { data: packages }, secrets] = await Promise.all([
    loadPreview(teacherId, chosen),
    supabase
      .from("accountant_packages")
      .select("id, status, income_docs, expense_docs, missing_docs, approved_at, sent_at, file_size")
      .eq("period_start", chosen.start)
      .eq("period_end", chosen.end)
      .order("created_at", { ascending: false }),
    decryptFields(teacherId, { accountant_name: profile.accountant_name_enc, accountant_email: profile.accountant_email_enc }),
  ]);
  const latest = packages?.[0];
  const a = preview.attention;
  const needsAttention = attentionCount(a) > 0;
  const inProgress = chosen.end >= today;
  const s = preview.summary;

  return (
    <main>
      <TestBanner />
      <h1>חבילה לרואה החשבון</h1>
      <p className="muted">הכנסות והוצאות של התקופה, גיליון אקסל מסכם ותיקייה עם המסמכים. שום דבר לא נשלח בלי אישור שלך.</p>

      <nav className="card" aria-label="תקופה">
        {options.map((p) => (
          <div className="row" key={p.start}>
            <Link href={`/accountant?start=${p.start}`}>{periodLabel(p)}</Link>
            <span className="muted">{p.start === chosen.start ? "נבחרה" : p.end >= today ? "עוד לא הסתיימה" : ""}</span>
          </div>
        ))}
      </nav>

      <h2>{periodLabel(chosen)}</h2>
      {sp.approved && <p className="ok" role="status">החבילה הוכנה. אפשר להוריד ולבדוק, ואז לשלוח.</p>}
      {sp.sent && <p className="ok" role="status">החבילה נשלחה לרואה החשבון.</p>}
      {sp.error && <p className="error" role="alert">{ERRORS[sp.error] ?? "משהו השתבש."}</p>}
      {inProgress && <p className="notice">התקופה עוד לא הסתיימה, והסכומים יעודכנו עד סופה.</p>}

      <div className="card">
        {s.months.map((m) => (
          <div key={m.month}>
            <h3>{monthLabel(m.month)}</h3>
            <div className="row"><span>הכנסות ({m.income.count} מסמכים)</span><strong>{agorot(m.income.total)} ₪</strong></div>
            <div className="row"><span>הוצאות ({m.expenses.count} מסמכים)</span><strong>{agorot(m.expenses.total)} ₪</strong></div>
          </div>
        ))}
        <hr />
        <div className="row"><span>סה"כ הכנסות</span><strong>{agorot(s.income.total)} ₪</strong></div>
        <div className="row"><span>מע"מ הכנסות</span><strong>{agorot(s.income.vat)} ₪</strong></div>
        <div className="row"><span>סה"כ הוצאות</span><strong>{agorot(s.expenses.total)} ₪</strong></div>
        <div className="row"><span>מע"מ הוצאות</span><strong>{agorot(s.expenses.vat)} ₪</strong></div>
      </div>

      {needsAttention && (
        <div className="card">
          <h3>כדאי לסגור לפני השליחה</h3>
          <ul>
            {a.expensesWaiting > 0 && <li>{a.expensesWaiting} עמודי הוצאות עוד לא נקראו. <Link href="/expenses">להוצאות</Link></li>}
            {a.expensesUnreadable > 0 && <li>{a.expensesUnreadable} עמודים לא נקראו ומחכים להשלמה שלך. <Link href="/expenses">להוצאות</Link></li>}
            {a.expensesPossibleDuplicate > 0 && <li>{a.expensesPossibleDuplicate} כפילויות אפשריות מחכות להחלטה. הן לא נספרות עד שתחליט/י. <Link href="/expenses">להוצאות</Link></li>}
            {a.incomeReportsToReview > 0 && <li>{a.incomeReportsToReview} דוחות הכנסות עם אזהרות שלא נבדקו. <Link href="/income">להכנסות</Link></li>}
            {a.monthsWithoutIncome.length > 0 && <li>אין הכנסות מ{a.monthsWithoutIncome.map(monthLabel).join(", ")}. אולי חסר דוח הכנסות. <Link href="/income">להעלאת דוח</Link></li>}
          </ul>
          <p className="muted">אפשר גם להפיק את החבילה כמו שהיא. מה שלא נספר לא ייכנס אליה.</p>
        </div>
      )}

      {!latest ? (
        <form action={approvePackage}>
          <input type="hidden" name="start" value={chosen.start} />
          <button className="btn" type="submit">אישור המספרים והכנת החבילה</button>
          <p className="muted">ההכנה לא שולחת כלום. אחריה אפשר להוריד ולבדוק.</p>
        </form>
      ) : (
        <div className="card">
          <div className="row"><span>סטטוס</span><strong>{latest.status === "sent" ? "נשלחה" : latest.status === "failed" ? "השליחה נכשלה" : "מוכנה, עוד לא נשלחה"}</strong></div>
          <div className="row"><span>מסמכי הכנסה, מסמכי הוצאה</span><strong>{latest.income_docs}, {latest.expense_docs}</strong></div>
          <div className="row"><span>גודל</span><strong>{(latest.file_size / 1024 / 1024).toFixed(1)}MB</strong></div>
          <a className="btn secondary" href={`/accountant/${latest.id}/download`}>הורדת החבילה</a>
          {latest.status !== "sent" && (
            secrets.accountant_email ? (
              <form action={sendPackage}>
                <input type="hidden" name="id" value={latest.id} />
                <p>לשלוח את החבילה ל{secrets.accountant_name ? `${secrets.accountant_name}, ` : ""}{secrets.accountant_email}?</p>
                {!mailConfigured() && <p className="notice">שליחת מייל עוד לא הופעלה. אפשר להוריד ולשלוח בעצמך.</p>}
                {latest.file_size > MAX_EMAIL_BYTES && <p className="warn">החבילה גדולה מדי למייל. כדאי להוריד ולשלוח בעצמך.</p>}
                <button className="btn" type="submit" disabled={!mailConfigured() || latest.file_size > MAX_EMAIL_BYTES}>כן, לשלוח לרואה החשבון</button>
              </form>
            ) : (
              <p className="warn">לא שמור מייל של רואה החשבון. אפשר להוסיף ב<Link href="/profile">עריכת הפרופיל</Link>.</p>
            )
          )}
          {latest.status !== "sent" && (
            <form action={approvePackage}>
              <input type="hidden" name="start" value={chosen.start} />
              <button className="btn link" type="submit">הכנה מחדש (אחרי שינויים)</button>
            </form>
          )}
        </div>
      )}
      <Link className="btn secondary" href="/home">חזרה</Link>
    </main>
  );
}
