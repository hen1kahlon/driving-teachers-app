import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { TestBanner } from "@/components/TestBanner";
import { STATUS_TEXT, WEB_SERVICES, checkConnections, type Status } from "@/lib/connections/check";
import { qty } from "@/lib/he";
import { createServiceClient } from "@/lib/supabase/server";
import { requireAdmin } from "../guard";
import { moveKeysToKms } from "./actions";

export const metadata = { title: "חיבורים לשירותים" };

export const maxDuration = 60;

const BADGE: Record<Status, string> = { ok: "accepted", attention: "needs_review", refused: "rejected", unreachable: "needs_review", missing: "pending", set: "pending" };

/** Which outside services are connected. Shows names of settings only, never their values. */
export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ check?: string; moved?: string; failed?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const probed = sp.check === "1";
  const [list, oldKeys] = await Promise.all([
    checkConnections(WEB_SERVICES, process.env, { probe: probed }),
    createServiceClient().from("teacher_keys").select("user_id", { count: "exact", head: true }).eq("key_provider", "env"),
  ]);
  if (oldKeys.error) throw new Error("keys_read_failed"); // not "no keys left"
  const left = oldKeys.count ?? 0;
  const onKms = process.env.ENCRYPTION_KEY_PROVIDER === "aws-kms";
  return (
    <main>
      <TestBanner />
      <h1>חיבורים לשירותים</h1>
      <p className="muted">הבדיקה שואלת כל שירות שאלה אחת. היא לא שולחת מייל, לא מפרסמת, לא מעלה כלום ולא עולה כסף.</p>
      {sp.moved !== undefined && <p className="ok" role="status">{qty(Number(sp.moved) || 0, "מפתח אחד הועבר", "מפתחות הועברו")} ל-AWS.</p>}
      {Number(sp.failed) > 0 && <p className="error" role="alert">{qty(Number(sp.failed), "מפתח אחד לא הועבר", "מפתחות לא הועברו")}. שום מידע לא אבד, ואפשר לנסות שוב.</p>}
      {sp.error && <p className="error" role="alert">ההעברה לא התחילה. כדאי לבדוק שהחיבור ל-AWS עובד ולנסות שוב.</p>}

      <form method="get">
        <button className="btn" type="submit" name="check" value="1">לבדוק עכשיו</button>
      </form>

      {list.map((c) => (
        <div className="card" key={c.id}>
          <div className="row"><strong>{c.name}</strong><span className={`badge ${BADGE[c.status]}`}>{STATUS_TEXT[c.status]}</span></div>
          {c.missing.length > 0 && <div className="muted">חסר ב-Vercel:<div dir="ltr">{c.missing.join(", ")}</div></div>}
          {c.note && <p className="muted">{c.note}</p>}
        </div>
      ))}
      <p className="muted">התמלול והעריכה רצים במחשב נפרד, ושם בודקים עם <span dir="ltr">npm run worker:check</span>.</p>

      <h2>מפתחות ההצפנה של המורים</h2>
      <div className="card">
        <p>{left === 0 ? (onKms ? "כל המפתחות מוגנים ב-AWS תל אביב." : "אין מפתחות שמחכים להעברה.") : `${qty(left, "מפתח אחד עוד מוגן", "מפתחות עוד מוגנים")} במפתח הזמני.`}</p>
        {left > 0 && onKms && (
          <form action={moveKeysToKms}>
            <SubmitButton pendingText="מעביר...">העברת המפתחות ל-AWS</SubmitButton>
            <p className="muted">המסמכים עצמם לא משתנים. אפשר ללחוץ שוב אם משהו נעצר באמצע.</p>
          </form>
        )}
      </div>
      <Link className="btn secondary" href="/admin">חזרה לניהול</Link>
    </main>
  );
}
