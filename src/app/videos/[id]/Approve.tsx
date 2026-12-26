"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function Approve({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function approve() {
    setBusy(true);
    const res = await fetch("/videos/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    setFailed(!res?.ok);
    setBusy(false);
    router.refresh();
  }
  return (
    <>
      <button className="btn" disabled={busy} onClick={approve}>{busy ? "מאשר..." : "אישור הסרטון"}</button>
      {failed && <p className="error" role="alert">האישור לא נשמר. אפשר לנסות שוב.</p>}
    </>
  );
}
