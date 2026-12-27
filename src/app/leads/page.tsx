import { CopyButton } from "@/app/vat/CopyButton";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { TestBanner } from "@/components/TestBanner";
import { signedInTeacher } from "@/lib/expenses/view";
import { durationText } from "@/lib/he";
import { LICENSE_HE, SOURCES, SOURCE_HE, STATUS_HE, THEORY_HE, fmtMinutes, leadStats, type License, type Source, type Status, type Theory } from "@/lib/leads/rules";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "פניות" };

const ERR: Record<string, string> = { settings: "לא הצלחנו לשמור את ההגדרות.", missing: "הפנייה לא נמצאה.", bad: "הפעולה לא תקינה.", failed: "הפעולה לא הצליחה, ושום דבר לא השתנה. אפשר לנסות שוב." };

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? "עכשיו" : `לפני ${durationText(m)}`;
}

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ saved?: string; deleted?: string; e?: string }> }) {
  const q = await searchParams;
  const teacher = await signedInTeacher();
  if (!teacher) redirect("/login");
  const supabase = await createClient();
  const [{ data: page, error: pageErr }, { data: leads, error: leadsErr }] = await Promise.all([
    supabase.from("lead_pages").select("slug, enabled, retention_days").eq("teacher_id", teacher).maybeSingle(),
    supabase.from("leads").select("id, first_name, phone, license, area, theory, preferred_times, is_minor, source, status, created_at, first_response_at").order("created_at", { ascending: false }).limit(200),
  ]);
  if (pageErr || leadsErr) throw new Error("leads_read_failed"); // not "no inquiries yet"
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host") ?? ""}`;
  const stats = leadStats(leads ?? []);

  return (
    <main>
      <TestBanner />
      <h1>פניות</h1>
      {q.saved && <p className="ok" role="status">נשמר.</p>}
      {q.deleted && <p className="ok" role="status">הפנייה נמחקה.</p>}
      {q.e && <p className="warn" role="alert">{ERR[q.e] ?? "משהו השתבש."}</p>}

      <div className="card">
        <h2>הדף שלי להשארת פרטים</h2>
        <form method="post" action="/leads/action">
          <input type="hidden" name="intent" value="settings" />
          <label className="check"><input type="checkbox" name="enabled" defaultChecked={page?.enabled ?? false} /> הדף פעיל (אפשר להשאיר בו פרטים)</label>
          <label>כמה ימים לשמור פנייה לפני מחיקה אוטומטית
            <input name="retention" type="number" min={7} max={365} defaultValue={page?.retention_days ?? 90} />
          </label>
          <button className="btn" type="submit">שמירה</button>
        </form>
        {page?.enabled && (
          <>
            <p className="muted">קישור לכל מקור, כדי לדעת מאיפה הגיעו. מעתיקים ומדביקים בפרופיל, בסרטון או בקוד QR.</p>
            <ul className="copy-list">
              {SOURCES.map((s) => (
                <li key={s} className="row"><span>{SOURCE_HE[s]}</span><CopyButton value={`${base}/l/${page.slug}${s === "direct" ? "" : `?s=${s}`}`} label={`קישור ל${SOURCE_HE[s]}`} /></li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="card">
        <h2>איך זה הולך</h2>
        <div className="row"><span>פניות שמורות</span><strong>{stats.total}</strong></div>
        <div className="row"><span>מחכות למענה</span><strong>{stats.waiting}</strong></div>
        <div className="row"><span>זמן מענה רגיל</span><strong>{fmtMinutes(stats.medianResponseMinutes)}</strong></div>
        {stats.bySource.length > 0 && (
          <>
            <h3>לפי מקור</h3>
            {stats.bySource.map((s) => (
              <div className="row" key={s.source}><span>{SOURCE_HE[s.source as Source] ?? s.source}</span><span>{s.total === 1 ? "פנייה אחת" : `${s.total} פניות`}{s.lessons > 0 && `, נקבע שיעור: ${s.lessons}`}</span></div>
            ))}
          </>
        )}
      </div>

      <div className="card">
        <h2>הפניות</h2>
        {!leads?.length && <p className="muted">עוד אין פניות.</p>}
        {leads?.map((l) => (
          <div key={l.id} style={{ borderBottom: "1px solid #e5e7eb", padding: "10px 0" }}>
            <div className="row">
              <strong>{l.first_name}{l.is_minor ? " (מתחת ל-18)" : ""}</strong>
              <span>{STATUS_HE[l.status as Status]} · {ago(l.created_at)}</span>
            </div>
            <div className="muted">
              {LICENSE_HE[l.license as License]} · {SOURCE_HE[l.source as Source] ?? l.source} · {l.theory === "unknown" ? "תיאוריה: לא ידוע" : THEORY_HE[l.theory as Theory]}
              {l.area ? ` · ${l.area}` : ""}{l.preferred_times ? ` · ${l.preferred_times}` : ""}
            </div>
            <div className="row" dir="ltr"><span>{l.phone}</span></div>
            {l.is_minor && <p className="warn">קטין: להשיב עניינית, והרשמה רק באישור הורה.</p>}
            <form method="post" action="/leads/action" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input type="hidden" name="id" value={l.id} />
              <button className="btn" name="intent" value="reply" type="submit">מענה בוואטסאפ</button>
              <select name="status" defaultValue={l.status} aria-label="סטטוס">
                {(Object.keys(STATUS_HE) as Status[]).map((s) => <option key={s} value={s}>{STATUS_HE[s]}</option>)}
              </select>
              <button className="btn secondary" name="intent" value="status" type="submit">עדכון סטטוס</button>
            </form>
            <ConfirmDelete label="מחיקת הפנייה" warning="כל הפרטים של הפנייה יימחקו, למשל אם ביקשו לא לפנות שוב. אי אפשר לשחזר.">
              <form method="post" action="/leads/action">
                <input type="hidden" name="id" value={l.id} />
                <button className="btn danger-solid" name="intent" value="delete" type="submit">כן, למחוק</button>
              </form>
            </ConfirmDelete>
          </div>
        ))}
      </div>
      <Link className="btn secondary" href="/marketing">חזרה</Link>
    </main>
  );
}
