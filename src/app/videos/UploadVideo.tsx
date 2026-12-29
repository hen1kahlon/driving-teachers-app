"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { post } from "@/lib/post";
import { MAX_VIDEO_BYTES, VIDEO_BUCKET, VIDEO_ERRORS, videoType } from "@/lib/video/rules";
import { sendFile } from "@/lib/video/send-file";

export function UploadVideo() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  async function upload(file: File) {
    setMsg(null);
    if (file.size > MAX_VIDEO_BYTES) return setMsg(VIDEO_ERRORS.too_large);
    const type = videoType(file.name, file.type);
    if (!type) return setMsg(VIDEO_ERRORS.bad_type);
    setBusy(true);
    setPercent(0);
    let id: string | null = null;
    // An upload that did not finish is taken off the list, so it does not stay "uploading" for ever.
    const giveUp = async (code?: string) => {
      if (id) await post("/videos/delete", { id });
      setMsg(VIDEO_ERRORS[code ?? "failed"] ?? VIDEO_ERRORS.failed);
      router.refresh();
    };
    try {
      const start = await post("/videos/start", { name: file.name, size: file.size, type });
      const s = (await start?.json().catch(() => null)) as { id?: string; token?: string; path?: string; error?: string } | null;
      if (!start?.ok || !s?.id || !s.token || !s.path) return setMsg(VIDEO_ERRORS[s?.error ?? "failed"] ?? VIDEO_ERRORS.failed);
      id = s.id;
      const to = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/upload/sign/${VIDEO_BUCKET}/${s.path}?token=${encodeURIComponent(s.token)}`;
      const sent = await sendFile(to, file, setPercent, { "content-type": type, "cache-control": "max-age=3600", "x-upsert": "false", apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! });
      if (!sent) return await giveUp();
      // The whole file went up: a short loss of reception now must not throw it away.
      let fin = await post("/videos/finish", { id: s.id });
      for (let again = 0; !fin && again < 3; again++) {
        await new Promise((r) => setTimeout(r, 4000));
        fin = await post("/videos/finish", { id: s.id });
      }
      if (!fin?.ok) return await giveUp(((await fin?.json().catch(() => null)) as { error?: string } | null)?.error);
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
      <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm,.mov,.mp4,.m4v,.webm" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? `מעלה ${percent}%, לא לסגור את הדף...` : "העלאת סרטון"}
      </button>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
