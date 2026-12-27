"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDelete } from "./ConfirmDelete";

type Props = { id: string; label: string; warning: string; action: string; path: string; failed: string };

/** Deletes or disconnects one thing, after a warning that opens in the page and not in a window of the browser. */
export function ConfirmPost({ id, label, warning, action, path, failed }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function send() {
    setBusy(true);
    setError(false);
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    setBusy(false);
    setError(!res?.ok);
    router.refresh();
  }
  return (
    <ConfirmDelete label={label} warning={warning}>
      <button type="button" className="btn danger-solid" disabled={busy} onClick={send}>{busy ? "רגע..." : action}</button>
      {error && <p className="error" role="alert">{failed}</p>}
    </ConfirmDelete>
  );
}
