"use client";

import { useState } from "react";
import { ERROR_HE, LICENSE_HE, LICENSES, THEORY, THEORY_HE, type Source } from "@/lib/leads/rules";

/**
 * Sends in the background, so a mistake shows a message and everything already typed stays in place.
 * Nothing personal goes into the address. Without scripts the form still posts and works as a normal page.
 */
export function LeadForm({ slug, source, retentionDays, initialError }: { slug: string; source: Source; retentionDays: number; initialError?: string }) {
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = new FormData(e.currentTarget);
    setBusy(true);
    setError(undefined);
    const res = await fetch("/api/leads", { method: "POST", headers: { accept: "application/json" }, body }).catch(() => null);
    const reply = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (reply?.ok) {
      window.location.assign(`/l/${slug}?sent=1`);
      return;
    }
    setBusy(false);
    setError(reply?.error ?? "failed");
  }

  return (
    <form method="post" action="/api/leads" className="card" onSubmit={send}>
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
      <label className="check"><input type="checkbox" name="isMinor" /> אני מתחת לגיל 18 (יידרש גם אישור הורה)</label>
      <label className="check"><input type="checkbox" name="consent" required /> מאשר/ת שיחזרו אליי בטלפון או בוואטסאפ בעניין הפנייה הזו בלבד</label>
      <p className="muted">נשמור רק את הפרטים האלה, לא נשתף אותם ולא נשלח הודעות שיווק. אם לא תתחילו ללמוד, הם יימחקו אחרי {retentionDays} ימים. <a href="/privacy">מדיניות פרטיות</a></p>
      {error && <p className="error" role="alert">{ERROR_HE[error] ?? ERROR_HE.failed}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "שולח..." : "שליחה"}</button>
    </form>
  );
}
