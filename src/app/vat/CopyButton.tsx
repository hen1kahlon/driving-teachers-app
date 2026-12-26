"use client";

import { useState } from "react";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<"" | "done" | "failed">("");
  return (
    <button
      type="button"
      className="btn secondary small"
      aria-label={`העתקה: ${label}`}
      onClick={() => navigator.clipboard.writeText(value).then(() => setState("done"), () => setState("failed"))}
    >
      {state === "done" ? "הועתק" : state === "failed" ? "לא הועתק" : "העתקה"}
    </button>
  );
}
