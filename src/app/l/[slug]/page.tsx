import { notFound } from "next/navigation";
import { ERROR_HE, LICENSE_HE, LICENSES, THEORY, THEORY_HE, sourceFrom } from "@/lib/leads/rules";
import { createServiceClient } from "@/lib/supabase/server";

export const metadata = { title: "השארת פרטים ללימודי נהיגה", robots: { index: false } };

export default async function LeadPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; sent?: string; e?: string }> }) {
  const { slug } = await params;
  const q = await searchParams;
  if (!/^[a-f0-9]{10}$/.test(slug)) notFound();
  const svc = createServiceClient();
  const { data: page } = await svc.from("lead_pages").select("teacher_id, enabled, retention_days").eq("slug", slug).maybeSingle();
  if (!page?.enabled) notFound();
  const { data: profile } = await svc.from("teacher_profiles").select("full_name, schools(name)").eq("user_id", page.teacher_id).maybeSingle();
  const who = (profile?.schools as unknown as { name: string } | null)?.name ?? profile?.full_name ?? "מורה לנהיגה";

  if (q.sent) {
    return (
      <main>
        <h1>תודה!</h1>
        <p role="status">הפרטים נשלחו ל{who}. יחזרו אליך בוואטסאפ או בטלפון בהקדם.</p>
      </main>
    );
  }
  const source = sourceFrom(q.s);
  return (
    <main>
      <h1>רוצים ללמוד נהיגה?</h1>
      <p>השאירו פרטים ו{who} יחזור אליכם.</p>
      {q.e && <p className="warn" role="alert">{ERROR_HE[q.e] ?? "משהו השתבש. אפשר לנסות שוב."}</p>}
      <form method="post" action="/api/leads" className="card">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="source" value={source} />
        <div style={{ position: "absolute", insetInlineStart: "-9999px" }} aria-hidden="true">
          <label>אל תמלאו<input name="website" tabIndex={-1} autoComplete="off" /></label>
        </div>
        <label>שם פרטי<input name="firstName" required maxLength={40} autoComplete="given-name" /></label>
        <label>טלפון<input name="phone" type="tel" inputMode="tel" required autoComplete="tel" placeholder="050-0000000" /></label>
        <label>איזה רישיון?
          <select name="license" required defaultValue="">
            <option value="" disabled>בחרו</option>
            {LICENSES.map((l) => <option key={l} value={l}>{LICENSE_HE[l]}</option>)}
          </select>
        </label>
        <label>עיר או אזור<input name="area" maxLength={60} autoComplete="address-level2" /></label>
        <label>תיאוריה
          <select name="theory" defaultValue="unknown">
            {THEORY.map((t) => <option key={t} value={t}>{THEORY_HE[t]}</option>)}
          </select>
        </label>
        <label>ימים ושעות נוחים<input name="preferredTimes" maxLength={120} /></label>
        <label><input type="checkbox" name="isMinor" /> אני מתחת לגיל 18 (יידרש גם אישור הורה)</label>
        <label><input type="checkbox" name="consent" required /> מאשר/ת שיחזרו אליי בטלפון או בוואטסאפ בעניין הפנייה הזו בלבד</label>
        <p className="muted">נשמור רק את הפרטים האלה, לא נשתף אותם ולא נשלח הודעות שיווק. אם לא תתחילו ללמוד, הם יימחקו אחרי {page.retention_days} ימים. <a href="/privacy">מדיניות פרטיות</a></p>
        <button className="btn" type="submit">שליחה</button>
      </form>
    </main>
  );
}
