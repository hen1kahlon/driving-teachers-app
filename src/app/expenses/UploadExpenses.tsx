"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { EXPENSE_UPLOAD_ERRORS } from "@/lib/expenses/messages";
import { FILE_WAIT_MS, post } from "@/lib/post";

type FileLine = { name: string; text: string; ok: boolean };
type ProcessReply = { processed: number; remaining: number; capReached: boolean; notConfigured: boolean; failed: boolean };

export function UploadExpenses({ waiting, ocrReady }: { waiting: number; ocrReady: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<FileLine[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [stopNote, setStopNote] = useState<string | null>(null);
  const resumed = useRef(false);

  async function readPages() {
    let done = 0, idle = 0;
    for (let round = 0; round < 100; round++) {
      const res = await post("/expenses/process", undefined, 130_000); // no reception: say so, do not stay "working"
      const reply = (await res?.json().catch(() => null)) as ProcessReply | null | undefined;
      if (!res?.ok || !reply) {
        setStopNote("הקריאה נעצרה בגלל תקלה. הקבצים נשמרו, ונמשיך כשתחזור לדף.");
        break;
      }
      done += reply.processed;
      setProgress(reply.remaining ? `נקראו ${done} עמודים, נשארו ${reply.remaining}...` : null);
      if (reply.notConfigured) {
        setStopNote("הקבצים נשמרו. הקריאה האוטומטית עוד לא הופעלה, והעמודים ימתינו לה.");
        break;
      }
      if (reply.capReached) {
        setStopNote("הגעת לתקרת העמודים החודשית. העמודים שנשארו נשמרו וימתינו לחודש הבא.");
        break;
      }
      if (reply.failed) {
        setStopNote("הקריאה נעצרה בגלל תקלה. הקבצים נשמרו, ונמשיך כשתחזור לדף.");
        break;
      }
      if (!reply.remaining) break;
      // Another tab is reading, or a page was left in the middle and is free again after three minutes.
      idle = reply.processed ? 0 : idle + 1;
      if (idle > 10) {
        setStopNote("העמודים שנשארו עדיין בקריאה. אפשר לצאת, ונמשיך כשתחזור לדף.");
        break;
      }
      if (idle) await new Promise((r) => setTimeout(r, 2000));
      router.refresh();
    }
    setProgress(null);
    router.refresh();
  }

  async function upload(files: FileList) {
    setBusy(true);
    setStopNote(null);
    const out: FileLine[] = [];
    for (const file of Array.from(files)) {
      setProgress(`מעלה את ${file.name}...`);
      const body = new FormData();
      body.append("file", file);
      try {
        const res = await post("/expenses/upload", body, FILE_WAIT_MS);
        if (!res) throw new Error("no_answer");
        const reply = await res.json().catch(() => ({ error: "failed" }));
        if (!res.ok) {
          out.push({ name: file.name, ok: false, text: EXPENSE_UPLOAD_ERRORS[reply.error] ?? EXPENSE_UPLOAD_ERRORS.failed });
        } else if (reply.kind === "already_uploaded") {
          out.push({ name: file.name, ok: true, text: "הקובץ הזה כבר הועלה בעבר. לא נוסף שוב." });
        } else {
          const parts = [reply.pages === 1 ? "עמוד אחד" : `${reply.pages} עמודים`];
          if (reply.samePages) parts.push(reply.samePages === 1 ? "אחד מהם כבר הועלה בעבר ולא ייקרא שוב" : `${reply.samePages} כבר הועלו בעבר ולא ייקראו שוב`);
          if (reply.skippedFiles) parts.push(`${reply.skippedFiles} קבצים בתוך ה-ZIP לא נתמכים ודולגו`);
          out.push({ name: file.name, ok: true, text: parts.join(", ") });
        }
      } catch {
        out.push({ name: file.name, ok: false, text: EXPENSE_UPLOAD_ERRORS.failed });
      }
      setLines([...out]);
    }
    if (inputRef.current) inputRef.current.value = "";
    await readPages();
    setBusy(false);
  }

  // Pages left waiting from an earlier visit are read when the page opens.
  useEffect(() => {
    if (waiting > 0 && ocrReady && !resumed.current) {
      resumed.current = true;
      setBusy(true);
      readPages().finally(() => setBusy(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, ocrReady]);

  return (
    <div>
      <label className="btn" htmlFor="expense-files" aria-disabled={busy} style={busy ? { opacity: 0.6 } : undefined}>
        {busy ? "עובד על זה..." : "העלאת קבלות וחשבוניות"}
      </label>
      <input
        ref={inputRef}
        id="expense-files"
        type="file"
        multiple
        accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/*,.zip,application/zip"
        style={{ display: "none" }}
        disabled={busy}
        onChange={(e) => e.target.files?.length && upload(e.target.files)}
      />
      <p className="muted">PDF (גם עם הרבה עמודים, כמו מ-CamScanner), תמונות, צילומי מסך או ZIP. אפשר לבחור כמה קבצים יחד.</p>
      {progress && <p className="notice" role="status">{progress}</p>}
      {lines.length > 0 && (
        <ul className="file-lines">
          {lines.map((l, i) => (
            <li key={i} className={l.ok ? "" : "error"}>
              <strong>{l.name}:</strong> {l.text}
            </li>
          ))}
        </ul>
      )}
      {stopNote && <p className="banner" role="status">{stopNote}</p>}
    </div>
  );
}
