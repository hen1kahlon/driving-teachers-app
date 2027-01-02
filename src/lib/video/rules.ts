export const VIDEO_BUCKET = "teacher-videos";
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export const STYLES = { clean: "נקי", colorful: "צבעוני", minimal: "מינימלי" } as const;
/** The phone number on the end card. */
export const VIDEO_PHONE = /^[0-9+\-\s]{7,20}$/;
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

/** What the teacher reads when the work on a video failed. */
const WORK_ERRORS: Record<string, string> = {
  ...LIMIT_ERRORS,
  no_speech: "לא שמענו דיבור בסרטון, ולכן אין מה לערוך. כדאי לבדוק שהמיקרופון עבד ולהעלות סרטון אחר.",
  no_audio: "אין קול בסרטון הזה, ולכן אי אפשר לערוך אותו. כדאי להעלות סרטון עם קול.",
  too_long: "הסרטון ארוך מדי לעריכה. כדאי לקצר אותו ולהעלות שוב.",
  bad_duration: "לא הצלחנו לקרוא את הקובץ. כדאי לשמור אותו כ-MP4 ולהעלות שוב.",
  interrupted: "העבודה על הסרטון נעצרה באמצע. אפשר לנסות שוב.",
  download_failed: "לא הצלחנו לקרוא את הסרטון מהאחסון. אפשר לנסות שוב.",
  upload_failed: "הסרטון נערך, אבל השמירה שלו נכשלה. אפשר לנסות שוב.",
  save_failed: "הסרטון נערך, אבל השמירה שלו נכשלה. אפשר לנסות שוב.",
  ffmpeg_failed: "תוכנת העריכה נעצרה באמצע הסרטון. אפשר לנסות שוב.",
  ffprobe_failed: "לא הצלחנו לקרוא את הקובץ. אפשר לנסות שוב, ואם זה חוזר, לשמור אותו כ-MP4 ולהעלות מחדש.",
  scene_failed: "ההמחשות לא נבנו. אפשר לנסות שוב, או לבטל את ההמחשות ולערוך בלעדיהן.",
};
/** The file itself is the problem: editing it again gives the same result, so no edit button is shown. */
export const isFileProblem = (code: string | null) => ["no_speech", "no_audio", "too_long", "bad_duration"].includes(code ?? "");
export const workErrorText = (code: string | null) =>
  (code && WORK_ERRORS[code]) || (code?.startsWith("transcribe_") ? "שירות התמלול לא עבד. הסרטון שמור, ואפשר לנסות שוב." : "הייתה תקלה אצלנו. הסרטון שמור, ואפשר לנסות שוב.");
/** A code without words of its own is shown next to the reason, so that support can find the fault. */
export const supportCode = (code: string | null) => (code && !(code in WORK_ERRORS) ? code : null);
/** Trying again can help only when the fault is not in the file, and the file is still here. */
export const canRetry = (v: { status: string; error_code: string | null; raw_deleted_at: string | null }) => v.status === "failed" && !v.raw_deleted_at && !isFileProblem(v.error_code);

export const VIDEO_ERRORS: Record<string, string> = {
  ...LIMIT_ERRORS,
  bad_type: "אפשר להעלות סרטון בפורמט MP4, MOV או WEBM בלבד.",
  empty: "הקובץ ריק.",
  too_large: "הסרטון גדול מ-500 MB. אפשר לקצר אותו או לדחוס אותו ולנסות שוב.",
  too_many_uploads: "יש כבר כמה העלאות שלא הסתיימו. אפשר לנסות שוב בעוד זמן מה, או למחוק סרטונים שנתקעו בהעלאה.",
  failed: "ההעלאה נכשלה. אפשר לנסות שוב.",
};
