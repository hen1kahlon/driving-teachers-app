import { ConfirmDelete } from "@/components/ConfirmDelete";
import { SubmitButton } from "@/components/SubmitButton";
import { TestBanner } from "@/components/TestBanner";
import { SCOPE_HE, type Scope } from "@/lib/support/grant";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "./guard";
import { ackFailedAlerts, endSupportSession, redeemSupportCode, setSubscription, setSuspended } from "./actions";
import Link from "next/link";

export const metadata = { title: "ניהול" };

const ERR: Record<string, string> = {
  code: "הקוד לא תקין, פג או כבר נוצל.",
  input: "הערך שנשלח לא תקין.",
  failed: "הפעולה לא הצליחה.",
  ban: "הסימון נשמר, אבל חסימת הכניסה עצמה לא עודכנה. צריך לנסות שוב.",
  locked: "יותר מדי ניסיונות שגויים. אפשר לנסות שוב בעוד כמה דקות.",
};
const STATUS_HE: Record<string, string> = { trial: "ניסיון", active: "פעיל", canceled: "בוטל" };
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" }) : "");
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });

type Teacher = {
  user_id: string; full_name: string | null; email: string; signed_up_at: string; last_sign_in_at: string | null;
  school_name: string | null; subscription_status: string | null;
};
type Stat = { teacher_id: string; [k: string]: unknown };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string; ended?: string; saved?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const supabase = await createClient();
  // Operational data only: these functions return counts and statuses, never content.
  const [teachers, income, expenses, packages, grants, statuses, failedAlerts] = await Promise.all([
    supabase.rpc("admin_list_teachers"),
    supabase.rpc("admin_income_stats"),
    supabase.rpc("admin_expense_stats"),
    supabase.rpc("admin_package_stats"),
    supabase.rpc("admin_open_support_grants"),
    supabase.rpc("admin_teacher_status"),
    supabase.rpc("admin_failed_support_notifications"),
  ]);
  // Zeros and "no failed alerts" may be shown only after they were really read.
  if ([teachers, income, expenses, packages, grants, statuses, failedAlerts].some((r) => r.error)) throw new Error("admin_read_failed");
  const alertEmailMissing = !(process.env.ADMIN_ALERT_EMAIL ?? "").trim();
  const failed = (failedAlerts.data ?? []) as { grant_id: string; failed_since: string; error_code: string | null }[];
  const suspendedIds = new Set(((statuses.data ?? []) as { user_id: string; suspended: boolean }[]).filter((x) => x.suspended).map((x) => x.user_id));
  const by = (r: { data: unknown }) => new Map(((r.data ?? []) as Stat[]).map((s) => [s.teacher_id, s]));
  const inc = by(income), exp = by(expenses), pkg = by(packages);
  const list = (teachers.data ?? []) as Teacher[];

  return (
    <main>
      <TestBanner />
      <h1>ניהול</h1>
      {alertEmailMissing && (
        <div className="card" role="alert">
          <strong>כתובת המייל להתראות מנהל לא מוגדרת</strong>
          <p>בלי כתובת, כשהתראה למורה נכשלת אף אחד לא מקבל על כך מייל, ורק ההודעה כאן מתריעה. להגדיר את ADMIN_ALERT_EMAIL בסביבת הייצור. ההודעה הזו נעלמת רק כשהכתובת מוגדרת.</p>
        </div>
      )}
      {failed.length > 0 && (
        <div className="card" role="alert">
          <strong>התראות תמיכה שלא הגיעו למורים ({failed.length})</strong>
          <p>מורה שהתמיכה נכנסה לחשבון שלו לא קיבל על כך מייל. כדאי לוודא שהמייל של המערכת מוגדר, ולבדוק שהגישה שנפתחה מוכרת למורה.</p>
          <ul>
            {failed.map((f) => (
              <li key={f.grant_id}>{fmt(f.failed_since)} · קוד שגיאה: {f.error_code ?? "לא ידוע"}</li>
            ))}
          </ul>
          <form action={ackFailedAlerts}>
            {failed.map((f) => <input key={f.grant_id} type="hidden" name="grant" value={f.grant_id} />)}
            <button className="btn secondary" type="submit">טיפלתי בזה</button>
          </form>
        </div>
      )}
      {sp.error && <p className="error" role="alert">{ERR[sp.error] ?? "משהו השתבש."}</p>}
      {sp.ended && <p className="ok" role="status">הגישה הסתיימה.</p>}
      {sp.saved && <p className="ok" role="status">נשמר.</p>}
      <div className="row">
        <Link href="/admin/dashboard">דשבורד</Link>
        <Link href="/admin/settings">הגדרות כלליות</Link>
        <Link href="/admin/schools">בתי ספר לנהיגה</Link>
        <Link href="/admin/plans">חבילות מנוי</Link>
        <Link href="/admin/connections">חיבורים</Link>
      </div>

      <h2>גישת תמיכה בקוד</h2>
      <form action={redeemSupportCode} className="card">
        <label>
          הקוד שהמורה מסר
          <input name="code" inputMode="numeric" autoComplete="off" placeholder="0000 0000" style={{ direction: "ltr" }} />
        </label>
        <SubmitButton pendingText="בודק...">פתיחת גישה</SubmitButton>
      </form>

      {(grants.data ?? []).length > 0 && (
        <div className="card">
          <h3>גישות פתוחות</h3>
          {(grants.data as { grant_id: string; teacher_name: string | null; scopes: Scope[]; access_expires_at: string }[]).map((g) => (
            <div className="row" key={g.grant_id}>
              <Link href={`/admin/support/${g.grant_id}`}>{g.teacher_name ?? "מורה"}</Link>
              <span className="muted">{g.scopes.map((s) => SCOPE_HE[s]).join(", ")}, עד {fmtTime(g.access_expires_at)}</span>
              <form action={endSupportSession}>
                <input type="hidden" name="id" value={g.grant_id} />
                <button className="btn link" type="submit">סיום</button>
              </form>
            </div>
          ))}
        </div>
      )}

      <h2>מורים ({list.length})</h2>
      <p className="muted">מידע תפעולי בלבד: ספירות וסטטוסים, בלי תוכן.</p>
      {list.map((t) => {
        const i = inc.get(t.user_id), e = exp.get(t.user_id), p = pkg.get(t.user_id);
        const suspended = suspendedIds.has(t.user_id);
        return (
          <div className="card" key={t.user_id}>
            <div className="row"><strong>{t.full_name ?? "(ללא שם)"}</strong><span className="muted">{suspended ? "מושהה" : STATUS_HE[t.subscription_status ?? ""] ?? ""}</span></div>
            <div className="muted" style={{ direction: "ltr", textAlign: "right" }}>{t.email}</div>
            <div className="muted">{t.school_name ?? "ללא בית ספר"}, נרשם {fmt(t.signed_up_at)}, כניסה אחרונה {fmt(t.last_sign_in_at)}</div>
            <div className="muted">
              דוחות הכנסה: {Number(i?.reports ?? 0)} (נדחו {Number(i?.rejected ?? 0)}), עמודי הוצאות: {Number(e?.pages ?? 0)} (לא נקראו {Number(e?.unreadable ?? 0)}), חבילות: {Number(p?.packages ?? 0)} (נשלחו {Number(p?.sent ?? 0)})
            </div>
            <form action={setSubscription}>
              <input type="hidden" name="id" value={t.user_id} />
              <label>
                מנוי
                <select name="status" defaultValue={t.subscription_status ?? "trial"}>
                  <option value="trial">ניסיון</option>
                  <option value="active">פעיל</option>
                  <option value="canceled">בוטל</option>
                </select>
              </label>
              <label>
                סוף ניסיון
                <input type="date" name="trial_ends" />
              </label>
              <SubmitButton className="btn secondary" pendingText="מעדכן...">עדכון מנוי</SubmitButton>
            </form>
            {suspended ? (
              <form action={setSuspended}>
                <input type="hidden" name="id" value={t.user_id} />
                <input type="hidden" name="suspended" value="0" />
                <SubmitButton className="btn secondary" pendingText="מפעיל...">הפעלת החשבון מחדש</SubmitButton>
              </form>
            ) : (
              <ConfirmDelete label="השהיית החשבון" warning="המורה לא יוכל להיכנס לאפליקציה עד שהחשבון יופעל מחדש. שום מידע לא נמחק.">
                <form action={setSuspended}>
                  <input type="hidden" name="id" value={t.user_id} />
                  <input type="hidden" name="suspended" value="1" />
                  <SubmitButton className="btn danger-solid" pendingText="משהה...">כן, להשהות</SubmitButton>
                </form>
              </ConfirmDelete>
            )}
          </div>
        );
      })}
      <form action="/auth/signout" method="post">
        <button className="btn link" type="submit">יציאה</button>
      </form>
    </main>
  );
}
