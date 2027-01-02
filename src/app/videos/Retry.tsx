"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/post";

/** Sends a video that failed back to work, from the step that failed and with the same choices. */
export function Retry({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function send() {
    setBusy(true);
    const res = await post("/videos/render", { id, retry: true });
    setBusy(false);
    setFailed(!res?.ok);
    if (res) router.refresh();
  }
  return (
    <>
      <button type="button" className="btn secondary" disabled={busy} aria-label={`ניסיון חוזר: ${title}`} onClick={send}>{busy ? "שולח..." : "ניסיון חוזר"}</button>
      {failed && <p className="error" role="alert">הבקשה לא נשלחה. כדאי לבדוק שיש קליטה ולנסות שוב.</p>}
    </>
  );
}
