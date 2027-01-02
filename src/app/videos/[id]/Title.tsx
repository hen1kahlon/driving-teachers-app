"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/post";

/** The name of the video, with a button to change it. `suggestion` is what the teacher said first, for a video that has no real name. */
export function Title({ id, title, suggestion }: { id: string; title: string; suggestion: string }) {
  const router = useRouter();
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!value?.trim()) return;
    setBusy(true);
    const res = await post("/videos/title", { id, title: value });
    setBusy(false);
    setFailed(!res?.ok);
    if (!res?.ok) return;
    setValue(null);
    router.refresh();
  }

  if (value === null) {
    return (
      <div className="title-row">
        <h1>{title}</h1>
        <button type="button" className="inline" onClick={() => setValue(suggestion || title)}>שינוי שם</button>
      </div>
    );
  }
  return (
    <form onSubmit={save}>
      <label htmlFor="video-title">שם הסרטון</label>
      <input id="video-title" autoFocus maxLength={120} value={value} onChange={(e) => setValue(e.target.value)} />
      <div className="btn-row">
        <button className="btn" disabled={busy || !value.trim()}>{busy ? "שומר..." : "שמירת השם"}</button>
        <button type="button" className="btn secondary" onClick={() => setValue(null)}>ביטול</button>
      </div>
      {failed && <p className="error" role="alert">השם לא נשמר. אפשר לנסות שוב.</p>}
    </form>
  );
}
