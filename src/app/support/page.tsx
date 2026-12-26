import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { israelDate } from "@/lib/expenses/checks";
import { fmtDay, signedInTeacher } from "@/lib/expenses/view";
import { SCOPE_HE, grantState, type Scope } from "@/lib/support/grant";
import { createClient } from "@/lib/supabase/server";
import { CodeForm } from "./CodeForm";
import { revokeSupportGrant } from "./actions";

export const metadata = { title: "עזרה מהתמיכה" };

const ACTION_HE: Record<string, string> = {
  "support.code.created": "נוצר קוד תמיכה",
  "support.redeemed": "התמיכה הזינה את הקוד והתחברה",
  "support.revoked": "הגישה בוטלה",
  "support.viewed": "התמיכה צפתה באזור",
  "support.notice.seen": "ראית את ההתראה על כניסת התמיכה",
};
const REASON_HE: Record<string, string> = { teacher: "על ידך", replaced: "נסגר כי נוצר קוד חדש", admin: "על ידי התמיכה" };
const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ revoked?: string; e?: string }> }) {
  const sp = await searchParams;
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const [{ data: grants, error: e1 }, { data: log, error: e2 }] = await Promise.all([
    supabase
      .from("support_grants")
      .select("id, scopes, code_expires_at, redeemed_at, access_expires_at, revoked_at, created_at")
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("audit_log")
      .select("id, action, details, created_at")
      .like("action", "support.%")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  if (e1 || e2) throw new Error("support_read_failed"); // not "support never entered"
  const g = grants[0];
  const state = g ? grantState(g) : null;
  const open = state === "waiting" || state === "active";

  return (
    <main>
      <TestBanner />
      <h1>עזרה מהתמיכה</h1>
      <p className="muted">
        התמיכה לא רואה את התוכן שלך אף פעם בלי הסכמה. אם צריך עזרה, אפשר ליצור קוד חד-פעמי ולמסור אותו. הגישה לקריאה בלבד, מוגבלת בזמן, ואפשר לבטל בכל רגע.
      </p>
      {sp.revoked && !open && <p className="ok" role="status">הגישה בוטלה.</p>}
      {sp.e && <p className="error" role="alert">הביטול לא הצליח, והגישה עוד פתוחה. צריך לנסות שוב.</p>}

      {open && g ? (
        <div className="card">
          <p>
            <strong>{state === "active" ? "התמיכה מחוברת" : "קוד פעיל, ממתין להזנה"}</strong>
          </p>
          <p>אזורים: {(g.scopes as Scope[]).map((s) => SCOPE_HE[s]).join(", ")}</p>
          <p className="muted">
            {state === "active" && g.access_expires_at ? `הגישה נגמרת ב-${fmtTime(g.access_expires_at)}.` : `הקוד תקף עד ${fmtTime(g.code_expires_at)}.`}
          </p>
          <form action={revokeSupportGrant}>
            <input type="hidden" name="id" value={g.id} />
            <button className="btn" type="submit">ביטול הגישה עכשיו</button>
          </form>
        </div>
      ) : (
        <CodeForm />
      )}

      <h2>יומן גישה</h2>
      {!log?.length ? (
        <p className="muted">עוד לא הייתה גישה של התמיכה לחשבון.</p>
      ) : (
        <div className="card">
          {log.map((l) => {
            const d = l.details as { scope?: string; reason?: string; month?: string };
            return (
              <div className="row" key={l.id}>
                <span>
                  {ACTION_HE[l.action] ?? l.action}
                  {d.scope && ` (${SCOPE_HE[d.scope as Scope] ?? d.scope}${d.month ? `, ${d.month}` : ""})`}
                  {d.reason && ` ${REASON_HE[d.reason] ?? ""}`}
                </span>
                <span className="muted">{fmtDay(israelDate(new Date(l.created_at)))} {fmtTime(l.created_at)}</span>
              </div>
            );
          })}
        </div>
      )}
      <p className="muted">היומן נשמר ולא ניתן למחיקה, גם לא על ידי התמיכה.</p>
      <Link className="btn secondary" href="/home">חזרה</Link>
    </main>
  );
}
