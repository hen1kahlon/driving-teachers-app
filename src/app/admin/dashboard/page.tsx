import Link from "next/link";
import { TestBanner } from "@/components/TestBanner";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "../guard";

export const metadata = { title: "דשבורד ניהול" };

export type Dashboard = {
  attention: { gates_open: string[]; failed_alerts: number; email_notices_failed: number; posts_unknown: number; uploads_stuck: number; support_open: number; near_quota: number };
  health: { posts_failed_24h: number; posts_failed_7d: number; videos_failed_24h: number; videos_failed_7d: number; ocr_unreadable_7d: number; mail_queue_pending: number };
  teachers: { total: number; trial: number; active: number; canceled: number; suspended: number; new_this_month: number; signed_in_7d: number; trials_ending_7d: number };
  usage: { edit_minutes: number; posts_scheduled: number; ocr_pages: number };
};

/** What needs a person right now, in plain words. Empty means all is well. */
export function attentionItems(a: Dashboard["attention"], emailMissing: boolean): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  if (emailMissing) out.push({ text: "כתובת המייל להתראות מנהל לא מוגדרת (ADMIN_ALERT_EMAIL)", href: "/admin" });
  if (a.failed_alerts > 0) out.push({ text: `${a.failed_alerts} התראות תמיכה שלא הגיעו למורים`, href: "/admin" });
  if (a.posts_unknown > 0) out.push({ text: `${a.posts_unknown} פוסטים שלא ידוע אם עלו (המורה צריך לבדוק ברשת)` });
  if (a.uploads_stuck > 0) out.push({ text: `${a.uploads_stuck} העלאות שנשארו במצב "מעלה" יותר מ-24 שעות` });
  if (a.email_notices_failed > 0) out.push({ text: `${a.email_notices_failed} הודעות על שינוי כתובת מייל שלא נשלחו (30 יום אחרונים)` });
  if (a.support_open > 0) out.push({ text: `${a.support_open} גישות תמיכה פתוחות כרגע`, href: "/admin" });
  if (a.near_quota > 0) out.push({ text: `${a.near_quota} מורים קרובים לתקרת החבילה (80% ומעלה)`, href: "/admin/plans" });
  for (const g of a.gates_open) out.push({ text: `שער השקה פתוח: ${g}` });
  return out;
}

const Num = ({ n, label }: { n: number; label: string }) => (
  <div style={{ minWidth: 110 }}>
    <div style={{ fontSize: 28, fontWeight: 700 }}>{n}</div>
    <div className="muted">{label}</div>
  </div>
);

/** Wraps, so on a phone the numbers go down to the next line instead of stretching the page. */
const Nums = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>{children}</div>
);

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_dashboard");
  const d = data as Dashboard | null;
  const emailMissing = !(process.env.ADMIN_ALERT_EMAIL ?? "").trim();
  const updated = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }).format(new Date());
  const items = d ? attentionItems(d.attention, emailMissing) : [];

  return (
    <main>
      <TestBanner />
      <h1>דשבורד ניהול</h1>
      <div className="row"><Link href="/admin">חזרה לניהול</Link></div>
      <p className="muted">עודכן: {updated} (שעון ישראל). כל כניסה לדף קוראת נתונים חדשים.</p>
      {(error || !d) && <p className="error" role="alert">לא הצלחנו לקרוא את הנתונים.</p>}
      {d && (
        <>
          <div className="card" role={items.length ? "alert" : "status"}>
            <h2>מה דורש טיפול עכשיו</h2>
            {items.length === 0 ? <p className="ok">הכול תקין, אין מה לטפל.</p> : (
              <ul>
                {items.map((i) => <li key={i.text}>{i.href ? <Link href={i.href}>{i.text}</Link> : i.text}</li>)}
              </ul>
            )}
          </div>
          <div className="card">
            <h2>בריאות</h2>
            <Nums>
              <Num n={d.health.posts_failed_24h} label="פרסומים שנכשלו ב-24 שעות" />
              <Num n={d.health.posts_failed_7d} label="פרסומים שנכשלו ב-7 ימים" />
              <Num n={d.health.videos_failed_24h} label="עריכות שנכשלו ב-24 שעות" />
              <Num n={d.health.videos_failed_7d} label="עריכות שנכשלו ב-7 ימים" />
              <Num n={d.health.ocr_unreadable_7d} label="דפי הוצאות לא קריאים (7 ימים)" />
              <Num n={d.health.mail_queue_pending} label="מיילים בתור" />
            </Nums>
          </div>
          <div className="card">
            <h2>מורים ומנויים</h2>
            <Nums>
              <Num n={d.teachers.total} label="מורים" />
              <Num n={d.teachers.active} label="מנוי פעיל" />
              <Num n={d.teachers.trial} label="בניסיון" />
              <Num n={d.teachers.canceled} label="בוטלו" />
              <Num n={d.teachers.suspended} label="מושהים" />
              <Num n={d.teachers.new_this_month} label="חדשים החודש" />
              <Num n={d.teachers.signed_in_7d} label="נכנסו ב-7 ימים" />
              <Num n={d.teachers.trials_ending_7d} label="ניסיון נגמר בשבוע הקרוב" />
            </Nums>
          </div>
          <div className="card">
            <h2>שימוש החודש (חודש קלנדרי בישראל)</h2>
            <Nums>
              <Num n={d.usage.edit_minutes} label="דקות עריכה" />
              <Num n={Number(d.usage.posts_scheduled)} label="פרסומים שתוזמנו" />
              <Num n={Number(d.usage.ocr_pages)} label="דפי הוצאות שנסרקו" />
            </Nums>
            <p className="muted">ספירות וסטטוסים בלבד, בלי שמות, מיילים או תוכן של מורים או תלמידים.</p>
          </div>
        </>
      )}
    </main>
  );
}
