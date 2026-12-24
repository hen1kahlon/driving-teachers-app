"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LIMIT_ERRORS } from "@/lib/plans/rules";
import { PLATFORM_HE, type Platform } from "@/lib/social/platforms";

type Account = { id: string; platform: Platform; display_name: string };

async function post(path: string, body: unknown): Promise<string | null> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return null;
  const j = (await res.json().catch(() => null)) as { error?: string } | null;
  return (j?.error && LIMIT_ERRORS[j.error]) || (j?.error === "consent_required" && "צריך לאשר שיש הסכמה לפרסום של כל מי שמופיע בסרטון.") || "לא הצלחתי לתזמן. בדוק שבחרת רשת ושעה עתידית.";
}

export function Publish({ videoId, accounts, hasUnknown = false }: { videoId: string; accounts: Account[]; hasUnknown?: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [at, setAt] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);

  if (!accounts.length) return <p>כדי לפרסם צריך קודם <a href="/social">לחבר רשת חברתית</a>.</p>;

  async function schedule() {
    setBusy(true);
    setMsg(null);
    const err = await post("/videos/schedule", { videoId, accountIds: picked, caption, consent, at: at ? new Date(at).toISOString() : "" });
    setBusy(false);
    if (err) return setMsg(err);
    setPicked([]);
    router.refresh();
  }

  return (
    <div className="card">
      <h3>פרסום</h3>
      {hasUnknown && <p className="warn" role="alert">יש לסרטון הזה פוסט שלא ידוע אם עלה. בדוק אותו קודם ברשת וסמן מה ראית, כדי שלא יתפרסם פעמיים.</p>}
      {accounts.map((a) => (
        <label key={a.id} style={{ display: "block" }}>
          <input type="checkbox" checked={picked.includes(a.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, a.id] : picked.filter((x) => x !== a.id))} /> {PLATFORM_HE[a.platform]} · {a.display_name}
        </label>
      ))}
      <textarea placeholder="טקסט לפוסט (אפשר גם האשטאגים)" value={caption} maxLength={2200} rows={4} onChange={(e) => setCaption(e.target.value)} />
      <label>מתי לפרסם <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></label>
      <label style={{ display: "block" }}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> אני מאשר/ת שכל מי שמופיע בסרטון (תלמיד/ה, הורה של קטין/ה) הסכים לפרסום</label>
      <button className="btn" disabled={busy || !picked.length || !at || !consent} onClick={schedule}>{busy ? "מתזמן..." : "תזמן פרסום"}</button>
      {msg && <p role="alert">{msg}</p>}
    </div>
  );
}

export function CancelPost({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button className="btn secondary" onClick={async () => { await post("/videos/unschedule", { id }); router.refresh(); }}>ביטול</button>
  );
}

/** A post that got stuck while sending. It may be live: the teacher checks the network and says which. */
export function ResolvePost({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState("");
  async function send(outcome: "published" | "not_published") {
    setBusy(true);
    await post("/videos/resolve", { id, outcome, ref });
    setBusy(false);
    router.refresh();
  }
  return (
    <div>
      <p className="warn">הפרסום נתקע ולא ידוע אם הפוסט עלה. בדוק ברשת עצמה, ואז סמן מה ראית. לא נפרסם אותו שוב לבד, כדי שלא יהיה כפול.</p>
      <input placeholder="קישור לפוסט (לא חובה, אם הוא עלה)" value={ref} maxLength={300} onChange={(e) => setRef(e.target.value)} />
      <div className="row">
        <button className="btn secondary" disabled={busy} onClick={() => send("published")}>הפוסט עלה</button>
        <button className="btn secondary" disabled={busy} onClick={() => send("not_published")}>הפוסט לא עלה</button>
      </div>
    </div>
  );
}
