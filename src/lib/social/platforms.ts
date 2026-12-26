export const PLATFORMS = ["instagram", "facebook", "tiktok", "youtube"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_HE: Record<Platform, string> = { instagram: "אינסטגרם", facebook: "פייסבוק", tiktok: "טיקטוק", youtube: "יוטיוב Shorts" };
/** One login covers Instagram and Facebook (both come through the Facebook Page). */
export const PROVIDERS = ["meta", "google", "tiktok"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const PROVIDER_HE: Record<Provider, string> = { meta: "פייסבוק ואינסטגרם", google: "יוטיוב", tiktok: "טיקטוק" };
/** The reasons a teacher can do something about. Anything else is shown as a short code, for support. */
export const postErrorText = (code: string) =>
  ["needs_reconnect", "token_expired"].includes(code) || /_40[13]$/.test(code) ? "צריך לחבר מחדש את הרשת, ואז לתזמן שוב"
  : ["refresh_temporary", "read_failed", "no_video_link", "network"].includes(code) ? "תקלה זמנית, הפוסט לא נשלח. אפשר לתזמן שוב"
  : code === "video_not_approved" ? "הסרטון עוד לא אושר"
  : `קוד תקלה: ${code}`;
export const POST_STATUS_HE = { queued: "מתוזמן", publishing: "מפרסם...", published: "פורסם", failed: "נכשל", cancelled: "בוטל", unknown: "לא ידוע אם פורסם" } as const;
