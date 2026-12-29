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

/** In the queue for more than an hour: most likely nothing is working on it, and the teacher should know. */
export const waitsLong = (since: string, now = Date.now()) => now - Date.parse(since) > 3_600_000;

const BY_NAME: Record<string, (typeof VIDEO_TYPES)[number]> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", qt: "video/quicktime", webm: "video/webm" };
/** Some phones and browsers do not say what a file is, or use another name for it. Then its ending decides. A type that is clearly something else stays refused. */
export function videoType(name: unknown, type: unknown): (typeof VIDEO_TYPES)[number] | null {
  const known = VIDEO_TYPES.find((x) => x === type);
  if (known) return known;
  if (type && type !== "application/octet-stream" && !String(type).startsWith("video/")) return null;
  return BY_NAME[String(name ?? "").toLowerCase().split(".").pop() ?? ""] ?? null;
}

export function checkVideoRequest(name: unknown, size: unknown, type: unknown):
  { ok: true; title: string; size: number; type: (typeof VIDEO_TYPES)[number] } | { ok: false; code: "bad_type" | "empty" | "too_large" } {
  const t = videoType(name, type);
  if (!t) return { ok: false, code: "bad_type" };
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, code: "empty" };
  if (n > MAX_VIDEO_BYTES) return { ok: false, code: "too_large" };
  const title = String(name ?? "").replace(/\.[^.]+$/, "").replace(/[\u0000-\u001f]/g, "").slice(0, 120);
  return { ok: true, title, size: n, type: t };
}

import { LIMIT_ERRORS } from "../plans/rules";

/** What the teacher reads when the work on a video failed. Other codes are shown as they are, for support. */
const WORK_ERRORS: Record<string, string> = {
  ...LIMIT_ERRORS,
  no_speech: "לא שמענו דיבור בסרטון, ולכן אין מה לערוך. כדאי לבדוק שהמיקרופון עבד ולהעלות סרטון אחר.",
  no_audio: "אין קול בסרטון הזה, ולכן אי אפשר לערוך אותו. כדאי להעלות סרטון עם קול.",
  too_long: "הסרטון ארוך מדי לעריכה. כדאי לקצר אותו ולהעלות שוב.",
  bad_duration: "לא הצלחנו לקרוא את הקובץ. כדאי לשמור אותו כ-MP4 ולהעלות שוב.",
  interrupted: "העבודה על הסרטון נעצרה באמצע. אפשר לנסות שוב.",
};
/** The file itself is the problem: editing it again gives the same result, so no edit button is shown. */
export const isFileProblem = (code: string | null) => ["no_speech", "no_audio", "too_long", "bad_duration"].includes(code ?? "");
export const workErrorText = (code: string | null) => (code && WORK_ERRORS[code]) || `העריכה נכשלה${code ? ` (${code})` : ""}. אפשר לנסות שוב.`;

export const VIDEO_ERRORS: Record<string, string> = {
  ...LIMIT_ERRORS,
  bad_type: "אפשר להעלות סרטון בפורמט MP4, MOV או WEBM בלבד.",
  empty: "הקובץ ריק.",
  too_large: "הסרטון גדול מ-500 MB. אפשר לקצר אותו או לדחוס אותו ולנסות שוב.",
  too_many_uploads: "יש כבר כמה העלאות שלא הסתיימו. אפשר לנסות שוב בעוד זמן מה, או למחוק סרטונים שנתקעו בהעלאה.",
  failed: "ההעלאה נכשלה. אפשר לנסות שוב.",
};
