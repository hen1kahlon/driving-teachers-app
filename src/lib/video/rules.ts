export const VIDEO_BUCKET = "teacher-videos";
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export const STYLES = { clean: "נקי", colorful: "צבעוני", minimal: "מינימלי" } as const;
export const STATUS_HE = {
  uploading: "בהעלאה",
  uploaded: "הועלה, מחכה לעריכה",
  editing: "בעריכה",
  transcribing: "מתמלל",
  transcript_ready: "התמלול מוכן, מחכה לך",
  render_queued: "בתור לעריכה",
  rendering: "בעריכה",
  ready: "מוכן לאישור שלך",
  approved: "אושר",
  failed: "נכשל",
  expired: "הקבצים נמחקו",
} as const;

export function checkVideoRequest(name: unknown, size: unknown, type: unknown):
  { ok: true; title: string; size: number; type: (typeof VIDEO_TYPES)[number] } | { ok: false; code: "bad_type" | "empty" | "too_large" } {
  const t = VIDEO_TYPES.find((x) => x === type);
  if (!t) return { ok: false, code: "bad_type" };
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, code: "empty" };
  if (n > MAX_VIDEO_BYTES) return { ok: false, code: "too_large" };
  const title = String(name ?? "").replace(/\.[^.]+$/, "").replace(/[\u0000-\u001f]/g, "").slice(0, 120);
  return { ok: true, title, size: n, type: t };
}

import { LIMIT_ERRORS } from "../plans/rules";

export const VIDEO_ERRORS: Record<string, string> = {
  ...LIMIT_ERRORS,
  bad_type: "אפשר להעלות סרטון בפורמט MP4, MOV או WEBM בלבד.",
  empty: "הקובץ ריק.",
  too_large: "הסרטון גדול מ-500 MB. אפשר לקצר אותו או לדחוס אותו ולנסות שוב.",
  too_many_uploads: "יש כבר כמה העלאות שלא הסתיימו. אפשר לנסות שוב בעוד זמן מה, או למחוק סרטונים שנתקעו בהעלאה.",
  failed: "ההעלאה נכשלה. אפשר לנסות שוב.",
};
