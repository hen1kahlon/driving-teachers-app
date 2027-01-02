// What cameras, phones and WhatsApp call a file. A name made only of these, numbers and signs says nothing to the teacher.
const CAMERA = /\b(img|vid|video|mov|movie|mvi|dsc|dscn|dji|pxl|gopr|gh|gx|whatsapp|screen|recording|record|rec|clip|trim|copy|edited|final|raw|file|upload|at|am|pm|wa|mp4|m4v|webm)\b/gi;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** The day and the hour in Israel, so that two videos of one day do not look the same. */
function uploadedAt(createdAt: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(createdAt)).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} בשעה ${p.hour}:${p.minute}`;
}

/** A name to read on the screen: the one the video has, or when it was uploaded. */
export function videoTitle(title: string | null, createdAt: string): string {
  const t = (title ?? "").replace(UUID, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  const left = t.replace(/(\p{L})(?=\d)|(\d)(?=\p{L})/gu, "$1$2 ").replace(CAMERA, "");
  return /\p{L}{2}/u.test(left) ? t : `סרטון מ-${uploadedAt(createdAt)}`;
}
