"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { FILE_WAIT_MS, post } from "@/lib/post";
import { EXPENSE_UPLOAD_ERRORS } from "@/lib/expenses/messages";
import { FULL_FRAME, detectQuad, enhance, flatSize, toGray, validQuad, warpGray, type Gray, type Quad } from "@/lib/scan/geometry";

type Step = "pick" | "corners" | "preview" | "saving" | "saved";
type Shot = { file: File; source: ImageBitmap | HTMLImageElement; width: number; height: number; url: string; gray: Gray };

const PREVIEW_EDGE = 1200; // what the phone works with on screen
const SEND_LIMIT = 4 * 1024 * 1024; // same limit as the server
const SENDABLE = ["image/jpeg", "image/png", "image/webp"];

async function loadImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function sizeOf(src: ImageBitmap | HTMLImageElement) {
  return "naturalWidth" in src ? { width: src.naturalWidth, height: src.naturalHeight } : { width: src.width, height: src.height };
}

function drawScaled(src: ImageBitmap | HTMLImageElement, maxEdge: number) {
  const { width, height } = sizeOf(src);
  const s = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * s);
  canvas.height = Math.round(height * s);
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function grayToDataUrl(g: Gray): string {
  const canvas = document.createElement("canvas");
  canvas.width = g.width;
  canvas.height = g.height;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(g.width, g.height);
  for (let i = 0, p = 0; i < g.data.length; i++, p += 4) {
    img.data[p] = img.data[p + 1] = img.data[p + 2] = g.data[i];
    img.data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** The photo as sent: the original when it fits, otherwise a re-encoded JPEG (also turns HEIC into JPEG). */
async function fileToSend(shot: Shot): Promise<File> {
  if (shot.file.size <= SEND_LIMIT && SENDABLE.includes(shot.file.type)) return shot.file;
  for (const [edge, quality] of [[3200, 0.9], [2600, 0.85], [2000, 0.8]] as const) {
    const canvas = drawScaled(shot.source, edge);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= SEND_LIMIT) return new File([blob], "scan.jpg", { type: "image/jpeg" });
  }
  throw new Error("too_large");
}

export function ScanExpenses({ months, initialMonth }: { months: { value: string; label: string }[]; initialMonth: string }) {
  const router = useRouter();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<SVGSVGElement>(null);
  const [month, setMonth] = useState(initialMonth);
  const [step, setStep] = useState<Step>("pick");
  const [shot, setShot] = useState<Shot | null>(null);
  const [corners, setCorners] = useState<Quad>(FULL_FRAME);
  const [found, setFound] = useState(false);
  const [dragging, setDragging] = useState<number | null>(null);
  const [stageW, setStageW] = useState(0);
  const [flat, setFlat] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [saved, setSaved] = useState(0);
  const monthLabel = months.find((m) => m.value === month)?.label ?? "";

  async function onPhoto(file: File | undefined) {
    if (cameraRef.current) cameraRef.current.value = "";
    if (galleryRef.current) galleryRef.current.value = "";
    if (!file) return;
    setNote(null);
    try {
      const source = await loadImage(file);
      const canvas = drawScaled(source, PREVIEW_EDGE);
      const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      const gray = toGray(pixels.data, canvas.width, canvas.height);
      const quad = detectQuad(gray);
      setShot({ file, source, ...sizeOf(source), url: canvas.toDataURL("image/jpeg", 0.85), gray });
      setCorners(quad ?? FULL_FRAME);
      setFound(Boolean(quad));
      setStep("corners");
    } catch {
      setNote({ ok: false, text: "לא הצלחנו לפתוח את התמונה. אפשר לנסות לצלם שוב." });
      setStep("pick");
    }
  }

  function pointAt(e: ReactPointerEvent) {
    const r = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  }

  function onMove(e: ReactPointerEvent) {
    if (dragging === null) return;
    const p = pointAt(e);
    setCorners((q) => q.map((c, i) => (i === dragging ? p : c)) as Quad);
  }

  function showPreview(q = corners) {
    if (!shot) return;
    const g = enhance(warpGray(shot.gray, q, flatSize(q, shot.gray.width, shot.gray.height, 1000)));
    setFlat(grayToDataUrl(g));
    setStep("preview");
  }

  function rotate() {
    const q: Quad = [corners[3], corners[0], corners[1], corners[2]];
    setCorners(q);
    showPreview(q);
  }

  async function save() {
    if (!shot) return;
    setStep("saving");
    setNote(null);
    try {
      const body = new FormData();
      body.append("file", await fileToSend(shot));
      body.append("corners", JSON.stringify(corners));
      body.append("month", month);
      const res = await post("/expenses/scan/upload", body, FILE_WAIT_MS);
      if (!res) throw new Error("no_answer");
      const reply = await res.json().catch(() => ({ error: "failed" }));
      if (!res.ok) {
        setNote({ ok: false, text: EXPENSE_UPLOAD_ERRORS[reply.error] ?? EXPENSE_UPLOAD_ERRORS.failed });
        setStep("preview");
        return;
      }
      if (reply.kind === "already_uploaded") {
        setNote({ ok: true, text: "הצילום הזה כבר נשמר קודם. לא נוסף שוב." });
      } else {
        setSaved((n) => n + 1);
        setNote({ ok: true, text: "הקבלה נשמרה. היא תיקרא אוטומטית ותתויק לפי התאריך שמופיע בה." });
      }
      setShot(null);
      setFlat(null);
      setStep("saved");
    } catch (err) {
      const code = err instanceof Error && err.message === "too_large" ? "too_large" : "failed";
      setNote({ ok: false, text: EXPENSE_UPLOAD_ERRORS[code] });
      setStep("preview");
    }
  }

  const retake = () => {
    setShot(null);
    setFlat(null);
    setStep("pick");
    cameraRef.current?.click();
  };

  const pickers = (
    <>
      <input
        ref={cameraRef}
        id="scan-camera"
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: "none" }}
        onChange={(e) => onPhoto(e.target.files?.[0])}
      />
      <input
        ref={galleryRef}
        id="scan-gallery"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        style={{ display: "none" }}
        onChange={(e) => onPhoto(e.target.files?.[0])}
      />
    </>
  );

  const LOUPE = 112;
  const loupe =
    dragging !== null && shot && stageW ? (() => {
      const c = corners[dragging];
      const bgW = stageW * 2;
      const bgH = (bgW * shot.gray.height) / shot.gray.width;
      return (
        <div
          className="loupe"
          aria-hidden="true"
          style={{
            // Shown in the top corner away from the finger.
            [c.x > 0.5 ? "left" : "right"]: 8,
            width: LOUPE,
            height: LOUPE,
            backgroundImage: `url(${shot.url})`,
            backgroundSize: `${bgW}px ${bgH}px`,
            backgroundPosition: `${LOUPE / 2 - c.x * bgW}px ${LOUPE / 2 - c.y * bgH}px`,
          }}
        />
      );
    })() : null;

  return (
    <div className="scan">
      {pickers}
      {(step === "pick" || step === "saved") && (
        <div className="card">
          <label htmlFor="scan-month">לאיזה חודש הקבלות?</label>
          <select id="scan-month" value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <p className="muted">
            קבלה שיש בה תאריך מתויקת לפי התאריך שלה. החודש שבחרת משמש רק כשאין תאריך שאפשר לקרוא.
          </p>
        </div>
      )}

      {note && (
        <p className={note.ok ? "ok" : "error"} role="status">
          {note.text}
        </p>
      )}

      {step === "pick" && (
        <>
          <label className="btn" htmlFor="scan-camera">צילום קבלה</label>
          <label className="btn secondary" htmlFor="scan-gallery">בחירת תמונה מהגלריה</label>
          <p className="muted">טיפ: הניחו את הקבלה על משטח כהה, וצלמו מלמעלה. זווית קטנה או צל זה בסדר, אנחנו מיישרים ומנקים.</p>
        </>
      )}

      {step === "saved" && (
        <>
          <p className="muted">
            צילמת {saved === 1 ? "קבלה אחת" : `${saved} קבלות`} ל{monthLabel}.
          </p>
          <label className="btn" htmlFor="scan-camera">צילום הקבלה הבאה</label>
          <button type="button" className="btn secondary" onClick={() => router.push("/expenses")}>
            סיום וקריאת הקבלות
          </button>
        </>
      )}

      {step === "corners" && shot && (
        <>
          <p className={found ? "ok" : "warn"} role="status">
            {found
              ? "מצאנו את הקבלה. אם הפינות לא בדיוק בקצוות, גררו אותן."
              : "לא מצאנו את הקבלה בבירור. גררו את ארבע הפינות לקצות הקבלה."}
          </p>
          <div className="scan-stage">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot.url} alt="הצילום" draggable={false} />
            <svg
              ref={stageRef}
              viewBox={`0 0 ${shot.gray.width} ${shot.gray.height}`}
              onPointerMove={onMove}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
            >
              <polygon
                points={corners.map((c) => `${c.x * shot.gray.width},${c.y * shot.gray.height}`).join(" ")}
                className="scan-quad"
              />
              {corners.map((c, i) => (
                <g key={i}>
                  <circle cx={c.x * shot.gray.width} cy={c.y * shot.gray.height} r={Math.max(shot.gray.width, shot.gray.height) * 0.022} className="scan-handle" />
                  <circle
                    cx={c.x * shot.gray.width}
                    cy={c.y * shot.gray.height}
                    r={Math.max(shot.gray.width, shot.gray.height) * 0.06}
                    className="scan-hit"
                    aria-label={`פינה ${i + 1}`}
                    onPointerDown={(e) => {
                      (e.target as Element).setPointerCapture(e.pointerId);
                      setStageW(stageRef.current!.getBoundingClientRect().width);
                      setDragging(i);
                    }}
                  />
                </g>
              ))}
            </svg>
            {loupe}
          </div>
          <div className="btn-row">
            <button type="button" className="btn" disabled={!validQuad(corners)} onClick={() => showPreview()}>
              המשך
            </button>
            <button type="button" className="btn secondary" onClick={retake}>צילום מחדש</button>
          </div>
          {!validQuad(corners) && <p className="error">הפינות יוצרות צורה לא תקינה. גררו אותן לארבע הפינות של הקבלה.</p>}
        </>
      )}

      {(step === "preview" || step === "saving") && flat && (
        <>
          <p className="muted">כך הקבלה תישמר. הצילום המקורי נשמר גם הוא.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={flat} alt="הקבלה אחרי יישור וניקוי" className="scan-flat" />
          <div className="btn-row">
            <button type="button" className="btn" disabled={step === "saving"} onClick={save}>
              {step === "saving" ? "שומר..." : "שמירה"}
            </button>
            <button type="button" className="btn secondary" disabled={step === "saving"} onClick={() => setStep("corners")}>
              תיקון פינות
            </button>
          </div>
          <div className="btn-row">
            <button type="button" className="btn secondary" disabled={step === "saving"} onClick={rotate}>
              סיבוב
            </button>
            <button type="button" className="btn secondary" disabled={step === "saving"} onClick={retake}>
              צילום מחדש
            </button>
          </div>
        </>
      )}
    </div>
  );
}
