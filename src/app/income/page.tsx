import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { qty } from "@/lib/he";
import { reportBadge, SOURCE_HE, UPLOAD_ERRORS } from "@/lib/income/messages";
import { createClient } from "@/lib/supabase/server";
import { UploadForm } from "./UploadForm";

export const metadata = { title: "דוחות הכנסות" };

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" }) : "");
const fmtMoney = (n: number | string | null) =>
  n === null ? "" : Number(n).toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function IncomePage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  const { error, deleted } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/login");

  const { data: reports, error: readErr } = await supabase
    .from("income_reports")
    .select("id, source, status, reviewed_at, period_start, period_end, line_count, total_amount, created_at")
    .order("created_at", { ascending: false });
  if (readErr) throw new Error("income_read_failed"); // not "no reports yet"

  return (
    <main>
      <TestBanner />
      <h1>דוחות הכנסות</h1>
      <p className="muted">מפיקים דוח הכנסות בעדי מובייל או באלפא דרייב, ומעלים אותו לכאן. אנחנו קוראים אותו ובודקים שהסכומים מסתדרים.</p>
      {error && <p className="error" role="alert">{UPLOAD_ERRORS[error] ?? UPLOAD_ERRORS.failed}</p>}
      {deleted && <p className="ok" role="status">הדוח נמחק.</p>}
      <UploadForm />
      <details className="card">
        <summary>איך מעבירים דוח מהטלפון?</summary>
        <p><strong>אנדרואיד:</strong> בעדי מובייל לוחצים "שתף" ובוחרים באפליקציה הזו (אחרי שהתקנת אותה למסך הבית). הדוח נקלט מיד.</p>
        <p><strong>אייפון:</strong> בעדי מובייל לוחצים "שתף" ואז "שמירה בקבצים". אחר כך כאן: "העלאת דוח הכנסות" ובוחרים את הקובץ.</p>
        <p className="muted">קבלת דוחות במייל כבויה כרגע.</p>
      </details>

      <h2>דוחות שהעלית</h2>
      {!reports?.length && <p className="muted">עוד לא הועלו דוחות.</p>}
      {reports?.map((r) => (
        <Link key={r.id} href={`/income/${r.id}`} className="card report-row">
          <div className="row">
            <strong>{r.source ? SOURCE_HE[r.source as keyof typeof SOURCE_HE] : "קובץ לא מזוהה"}</strong>
            <span className={reportBadge(r).className}>{reportBadge(r).text}</span>
          </div>
          <p className="muted">הועלה ב-{fmtDate(r.created_at)}</p>
          {r.period_start && (
            <p className="muted">
              {fmtDate(r.period_start)} עד {fmtDate(r.period_end)}
            </p>
          )}
          {r.status !== "rejected" && (
            <p>
              {qty(r.line_count, "שורה אחת", "שורות")}, {fmtMoney(r.total_amount)} ₪
            </p>
          )}
        </Link>
      ))}
      <Link className="btn link" href="/money">חזרה</Link>
    </main>
  );
}
