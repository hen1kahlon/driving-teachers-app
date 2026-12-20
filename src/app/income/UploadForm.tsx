"use client";

import { useRef, useState } from "react";

export function UploadForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form ref={formRef} action="/income/upload" method="post" encType="multipart/form-data" onSubmit={() => setBusy(true)}>
      <label className="btn" htmlFor="file" aria-disabled={busy} style={busy ? { opacity: 0.6 } : undefined}>
        {busy ? "קורא את הדוח..." : "העלאת דוח הכנסות (PDF)"}
      </label>
      <input
        id="file"
        name="file"
        type="file"
        accept="application/pdf,.pdf"
        style={{ display: "none" }}
        disabled={busy}
        onChange={(e) => {
          if (e.target.files?.length) {
            setBusy(true);
            formRef.current?.requestSubmit();
          }
        }}
      />
    </form>
  );
}
