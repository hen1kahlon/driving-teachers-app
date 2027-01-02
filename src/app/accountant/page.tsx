import Link from "next/link";
import { redirect } from "next/navigation";
import { AlphaVatConfirmed, AlphaVatQuestion } from "@/components/AlphaVat";
import { SubmitButton } from "@/components/SubmitButton";
import { TestBanner } from "@/components/TestBanner";
import { monthsWithData } from "@/lib/accountant/data-months";
import { israelToday, lastCompletedPeriod, monthLabel, periodContaining, periodLabel } from "@/lib/accountant/period";
import { qty } from "@/lib/he";
import { mailConfigured } from "@/lib/accountant/send";
import { MAX_EMAIL_BYTES, MAX_MAILED_BYTES, attentionCount, loadPreview } from "@/lib/accountant/service";
import { fmtMoney, signedInTeacher } from "@/lib/expenses/view";
import { maskOf } from "@/lib/mask";
import { createClient } from "@/lib/supabase/server";
import { decryptFields } from "@/lib/teacher-secrets";
import { PrivateText } from "../profile/PrivateFields";
import { approvePackage, sendPackage } from "./actions";

export const metadata = { title: "חבילה לרואה החשבון" };

export const maxDuration = 300; // a package reads every document of the period, twice: clean and original

const ERRORS: Record<string, string> = {
  no_accountant: "לא שמור מייל של רואה החשבון. אפשר להוסיף בעריכת הפרופיל.",
  not_configured: "שליחת מייל עוד לא הופעלה. אפשר להוריד את החבילה ולשלוח בעצמך.",
  too_large: "החבילה גדולה מדי למייל. אפשר להוריד אותה ולשלוח בעצמך, למשל בוואטסאפ.",
  in_progress: "החבילה כבר בדרך לרואה החשבון. אפשר לרענן את הדף בעוד רגע, ואין צורך לשלוח שוב.",
  sent_not_saved: "החבילה נשלחה לרואה החשבון, אבל הסימון לא נשמר כאן. אין צורך לשלוח שוב.",
  build_failed: "לא הצלחנו להכין את החבילה, ולכן לא נשמר כלום. אפשר לנסות שוב.",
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
  const { data: profile, error: profileErr } = await supabase
    .from("teacher_profiles")
    .select("report_period_months, accountant_name_enc, accountant_email_enc")
    .eq("user_id", teacherId)
    .maybeSingle();
  if (profileErr) throw new Error("profile_read_failed"); // not "no profile yet"
  if (!profile) redirect("/onboarding");

  const length = profile.report_period_months;
  const today = israelToday();
  const last = lastCompletedPeriod(today, length);
  const current = periodContaining(Number(today.slice(0, 4)), Number(today.slice(5, 7)), length);
  const previous = lastCompletedPeriod(last.start, length);
  const at = (month: string) => periodContaining(Number(month.slice(0, 4)), Number(month.slice(5, 7)), length);
  // Any month that is not in the future opens its period, also an old one that is not on the short list.
  const asked = /^20\d{2}-(0[1-9]|1[0-2])-01$/.test(sp.start ?? "") && sp.start! <= today ? at(sp.start!) : null;
  const chosen = asked ?? last;
  const recent = [current, last, previous];
  const older = [...new Map((await monthsWithData()).filter((m) => m <= today).map((m) => at(m)).map((p) => [p.start, p])).values()]
    .filter((p) => !recent.some((x) => x.start === p.start));
  const chosenIsOld = !recent.some((p) => p.start === chosen.start);

  const [preview, { data: packages, error: packagesErr }, secrets] = await Promise.all([
    loadPreview(teacherId, chosen),
    supabase
      .from("accountant_packages")
      .select("id, status, income_docs, expense_docs, missing_docs, approved_at, sent_at, file_size")
      .eq("period_start", chosen.start)
      .eq("period_end", chosen.end)
      .order("created_at", { ascending: false }),
    decryptFields(teacherId, { accountant_name: profile.accountant_name_enc, accountant_email: profile.accountant_email_enc }),
  ]);
  if (packagesErr) throw new Error("packages_read_failed"); // not "no package yet"
  const latest = packages[0];
  const a = preview.attention;
  const needsAttention = attentionCount(a) > 0;
  const inProgress = chosen.end >= today;
  const s = preview.summary;
  const unknownVat = s.income.vatUnknown;
  const periodRow = (p: typeof last) => (
    <div className="row" key={p.start}>
      <Link href={`/accountant?start=${p.start}`}>{periodLabel(p)}</Link>
      <span className="muted">{p.start === chosen.start ? "נבחרה" : p.end >= today ? "עוד לא הסתיימה" : ""}</span>
    </div>
  );

  return (
    <main>
      <TestBanner />
      <h1>חבילה לרואה החשבון</h1>
      <p className="muted">הכנסות והוצאות של התקופה, גיליון אקסל מסכם ותיקיות עם המסמכים, גם נקיים לקריאה וגם המקור. שום דבר לא נשלח בלי אישור שלך.</p>

      <nav className="card" aria-label="תקופה">
        {recent.map(periodRow)}
        {older.length > 0 && (
          <details open={chosenIsOld}>
            <summary>תקופות קודמות עם מסמכים</summary>
            {older.map(periodRow)}
          </details>
        )}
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
            <div className="row"><span>הכנסות ({qty(m.income.count, "מסמך אחד", "מסמכים")})</span><strong className="amount">{agorot(m.income.total)} ₪</strong></div>
            <div className="row"><span>הוצאות ({qty(m.expenses.count, "מסמך אחד", "מסמכים")})</span><strong className="amount">{agorot(m.expenses.total)} ₪</strong></div>
          </div>
        ))}
        <hr />
        <div className="row"><span>סה"כ הכנסות</span><strong className="amount">{agorot(s.income.total)} ₪</strong></div>
        <div className="row"><span>מע"מ הכנסות</span><strong className="amount">{unknownVat.count > 0 && unknownVat.count === s.income.count ? "לא ידוע" : `${agorot(s.income.vat)} ₪`}</strong></div>
        {unknownVat.count > 0 && unknownVat.count < s.income.count && <p className="warn">לא כולל {agorot(unknownVat.total)} ₪ מאלפא דרייב, שהמע"מ שלהם לא ידוע.</p>}
        <div className="row"><span>סה"כ הוצאות</span><strong className="amount">{agorot(s.expenses.total)} ₪</strong></div>
        <div className="row"><span>מע"מ הוצאות</span><strong className="amount">{agorot(s.expenses.vat)} ₪</strong></div>
      </div>

      {unknownVat.count > 0 && !preview.alphaVatConfirmed && <AlphaVatQuestion />}
      {preview.alphaVatConfirmed && preview.hasAlpha && <AlphaVatConfirmed />}

      {needsAttention && (
        <div className="card">
          <h3>כדאי לסגור לפני השליחה</h3>
          <ul>
            {a.expensesWaiting > 0 && <li>{qty(a.expensesWaiting, "עמוד הוצאות אחד עוד לא נקרא", "עמודי הוצאות עוד לא נקראו")}. <Link href="/expenses">להוצאות</Link></li>}
            {a.expensesUnreadable > 0 && <li>{qty(a.expensesUnreadable, "עמוד אחד לא נקרא ומחכה", "עמודים לא נקראו ומחכים")} להשלמה שלך. <Link href="/expenses">להוצאות</Link></li>}
            {a.expensesPossibleDuplicate > 0 && <li>{qty(a.expensesPossibleDuplicate, "כפילות אפשרית אחת מחכה להחלטה. היא לא נספרת", "כפילויות אפשריות מחכות להחלטה. הן לא נספרות")} עד שתחליט/י. <Link href="/expenses">להוצאות</Link></li>}
            {a.incomeReportsToReview > 0 && <li>{qty(a.incomeReportsToReview, "דוח הכנסות אחד עם אזהרות שלא נבדק", "דוחות הכנסות עם אזהרות שלא נבדקו")}. <Link href="/income">להכנסות</Link></li>}
            {a.monthsWithoutIncome.length > 0 && <li>אין הכנסות מ{a.monthsWithoutIncome.map(monthLabel).join(", ")}. אולי חסר דוח הכנסות. <Link href="/income">להעלאת דוח</Link></li>}
          </ul>
          <p className="muted">אפשר גם להפיק את החבילה כמו שהיא. מה שלא נספר לא ייכנס אליה.</p>
        </div>
      )}

      {!latest ? (
        <form action={approvePackage}>
          <input type="hidden" name="start" value={chosen.start} />
          <SubmitButton pendingText="מכין את החבילה...">אישור המספרים והכנת החבילה</SubmitButton>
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
                <p>לשלוח את החבילה ל{secrets.accountant_name ?? "רואה החשבון"}? המייל: <PrivateText name="accountantEmail" mask={maskOf("accountantEmail", secrets.accountant_email)} label="מייל של רואה החשבון" /></p>
                {!mailConfigured() && <p className="notice">שליחת מייל עוד לא הופעלה. אפשר להוריד ולשלוח בעצמך.</p>}
                {latest.file_size > MAX_MAILED_BYTES ? <p className="warn">החבילה גדולה מדי למייל. כדאי להוריד ולשלוח בעצמך, למשל בוואטסאפ.</p>
                  : latest.file_size > MAX_EMAIL_BYTES && <p className="notice">החבילה גדולה, ולכן היא תישלח בכמה מיילים. כל המסמכים ייכנסו.</p>}
                <SubmitButton pendingText="שולח..." disabled={!mailConfigured() || latest.file_size > MAX_MAILED_BYTES}>כן, לשלוח לרואה החשבון</SubmitButton>
              </form>
            ) : (
              <p className="warn">לא שמור מייל של רואה החשבון. אפשר להוסיף ב<Link href="/profile">עריכת הפרופיל</Link>.</p>
            )
          )}
          {latest.status !== "sent" && (
            <form action={approvePackage}>
              <input type="hidden" name="start" value={chosen.start} />
              <SubmitButton className="btn link" pendingText="מכין את החבילה...">הכנה מחדש (אחרי שינויים)</SubmitButton>
            </form>
          )}
        </div>
      )}
      <Link className="btn secondary" href="/money">חזרה</Link>
    </main>
  );
}
