"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/post";

export function Approve({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function approve() {
    setBusy(true);
    const res = await post("/videos/approve", { id });
    setFailed(!res?.ok);
    setBusy(false);
    if (res) router.refresh();
  }
  return (
    <>
      <button className="btn" disabled={busy} onClick={approve}>{busy ? "מאשר..." : "אישור הסרטון"}</button>
      {failed && <p className="error" role="alert">האישור לא נשמר. אפשר לנסות שוב.</p>}
    </>
  );
}
