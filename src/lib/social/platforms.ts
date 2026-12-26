export const PLATFORMS = ["instagram", "facebook", "tiktok", "youtube"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_HE: Record<Platform, string> = { instagram: "אינסטגרם", facebook: "פייסבוק", tiktok: "טיקטוק", youtube: "יוטיוב Shorts" };
/** One login covers Instagram and Facebook (both come through the Facebook Page). */
export const PROVIDERS = ["meta", "google", "tiktok"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_HE: Record<Provider, string> = { meta: "פייסבוק ואינסטגרם", google: "יוטיוב", tiktok: "טיקטוק" };
/** Facebook and Instagram close an old version about two years after it came out. v26.0 is from July 2026: check the date again in 2028. */
export const GRAPH_VERSION = "v26.0";
const POST_ERRORS: Record<string, string> = {
  video_not_approved: "הסרטון עוד לא אושר",
  rate_limited: "הגענו למגבלת הפרסומים של הרשת. הפוסט לא נשלח, אפשר לתזמן שוב למחר",
  no_channel: "אין ערוץ יוטיוב בחשבון הזה. צריך לפתוח ערוץ ביוטיוב ואז לתזמן שוב",
  tt_private_account: "החשבון בטיקטוק פרטי, ולכן אי אפשר לפרסם בו לכולם. צריך להפוך אותו לציבורי בטיקטוק ואז לתזמן שוב",
  tt_not_audited: "טיקטוק עוד לא אישרה לאפליקציה לפרסם לכולם. הפוסט לא נשלח",
  tt_banned: "טיקטוק חסמה את החשבון הזה מפרסום. צריך לבדוק באפליקציה של טיקטוק",
};
/** The reasons a teacher can do something about. Anything else is shown as a short code, for support. */
export const postErrorText = (code: string) =>
  ["needs_reconnect", "token_expired"].includes(code) || /_401$/.test(code) ? "צריך לחבר מחדש את הרשת, ואז לתזמן שוב"
  : ["refresh_temporary", "read_failed", "no_video_link", "no_video_file", "network"].includes(code) ? "תקלה זמנית, הפוסט לא נשלח. אפשר לתזמן שוב"
  : POST_ERRORS[code] ?? `קוד תקלה: ${code}`;
export const POST_STATUS_HE = { queued: "מתוזמן", publishing: "מפרסם...", published: "פורסם", failed: "נכשל", cancelled: "בוטל", unknown: "לא ידוע אם פורסם" } as const;
