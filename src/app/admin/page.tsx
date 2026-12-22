import { TestBanner } from "@/components/TestBanner";
import { SCOPE_HE, type Scope } from "@/lib/support/grant";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "./guard";
import { endSupportSession, redeemSupportCode } from "./actions";
import Link from "next/link";

const ERR: Record<string, string> = {
  code: "הקוד לא תקין, פג או כבר נוצל.",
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

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string; ended?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const supabase = await createClient();
  // Operational data only: these functions return counts and statuses, never content.
  const [teachers, income, expenses, packages, grants] = await Promise.all([
    supabase.rpc("admin_list_teachers"),
    supabase.rpc("admin_income_stats"),
    supabase.rpc("admin_expense_stats"),
    supabase.rpc("admin_package_stats"),
    supabase.rpc("admin_open_support_grants"),
  ]);
  const by = (r: { data: unknown }) => new Map(((r.data ?? []) as Stat[]).map((s) => [s.teacher_id, s]));
  const inc = by(income), exp = by(expenses), pkg = by(packages);
  const list = (teachers.data ?? []) as Teacher[];

  return (
    <main>
      <TestBanner />
      <h1>ניהול</h1>
      {sp.ended && <p className="ok" role="status">הגישה הסתיימה.</p>}

      <h2>גישת תמיכה בקוד</h2>
      <form action={redeemSupportCode} className="card">
        <label>
          הקוד שהמורה מסר
          <input name="code" inputMode="numeric" autoComplete="off" placeholder="0000 0000" style={{ direction: "ltr" }} />
        </label>
        {sp.error && <p className="error" role="alert">{ERR[sp.error] ?? "משהו השתבש."}</p>}
        <button className="btn" type="submit">פתיחת גישה</button>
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
        return (
          <div className="card" key={t.user_id}>
            <div className="row"><strong>{t.full_name ?? "(ללא שם)"}</strong><span className="muted">{STATUS_HE[t.subscription_status ?? ""] ?? ""}</span></div>
            <div className="muted" style={{ direction: "ltr", textAlign: "right" }}>{t.email}</div>
            <div className="muted">{t.school_name ?? "ללא בית ספר"}, נרשם {fmt(t.signed_up_at)}, כניסה אחרונה {fmt(t.last_sign_in_at)}</div>
            <div className="muted">
              דוחות הכנסה: {Number(i?.reports ?? 0)} (נדחו {Number(i?.rejected ?? 0)}), עמודי הוצאות: {Number(e?.pages ?? 0)} (לא נקראו {Number(e?.unreadable ?? 0)}), חבילות: {Number(p?.packages ?? 0)} (נשלחו {Number(p?.sent ?? 0)})
            </div>
          </div>
        );
      })}
    </main>
  );
}
