"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MAX_VIDEO_BYTES, VIDEO_ERRORS } from "@/lib/video/rules";

export function UploadVideo() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function upload(file: File) {
    setMsg(null);
    if (file.size > MAX_VIDEO_BYTES) return setMsg(VIDEO_ERRORS.too_large);
    setBusy(true);
    let id: string | null = null;
    // An upload that did not finish is taken off the list, so it does not stay "uploading" for ever.
    const giveUp = async (code?: string) => {
      if (id) await fetch("/videos/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
      setMsg(VIDEO_ERRORS[code ?? "failed"] ?? VIDEO_ERRORS.failed);
      router.refresh();
    };
    try {
      const start = await fetch("/videos/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: file.name, size: file.size, type: file.type }),
      });
      const s = (await start.json().catch(() => null)) as { id?: string; token?: string; path?: string; error?: string } | null;
      if (!start.ok || !s?.id || !s.token || !s.path) return setMsg(VIDEO_ERRORS[s?.error ?? "failed"] ?? VIDEO_ERRORS.failed);
      id = s.id;
      const browser = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
      const up = await browser.storage.from("teacher-videos").uploadToSignedUrl(s.path, s.token, file, { contentType: file.type });
      if (up.error) return await giveUp();
      const fin = await fetch("/videos/finish", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: s.id }) });
      if (!fin.ok) return await giveUp(((await fin.json().catch(() => null)) as { error?: string } | null)?.error);
      setMsg("הסרטון הועלה.");
      router.refresh();
    } catch {
      await giveUp();
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="card">
      <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "מעלה, לא לסגור את הדף..." : "העלאת סרטון"}
      </button>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
