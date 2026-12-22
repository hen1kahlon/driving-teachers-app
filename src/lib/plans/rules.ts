// Pure rules for package limits. No database here, so they are easy to test.

export type PlanLimits = { editMinutes: number; posts: number };
export type Used = { editSeconds: number; posts: number };

/** First moment of the current month, Israel time (Asia/Jerusalem). */
export function monthStart(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit" }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === "year")!.value);
  const m = Number(parts.find((p) => p.type === "month")!.value);
  // Israel is UTC+2 or +3; take the earlier moment so a month never starts late.
  const guess = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
  const off = offsetHours(guess);
  return new Date(guess.getTime() - off * 3_600_000);
}
function offsetHours(at: Date): number {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hour12: false }).format(at));
  return (h - at.getUTCHours() + 24) % 24;
}

export const LIMIT_ERRORS: Record<string, string> = {
  plan_inactive: "המנוי לא פעיל, ולכן אי אפשר להמשיך. אפשר לפנות אלינו.",
  plan_limit_minutes: "הגעת למכסת דקות העריכה של החבילה החודש. המכסה מתחדשת בתחילת החודש.",
  plan_limit_posts: "הגעת למכסת הפרסומים של החבילה החודש. המכסה מתחדשת בתחילת החודש.",
};

/** Blocks when nothing is left, or when this video would go over. `addSeconds` is 0 when the length is not known yet. */
export function checkMinutes(limit: PlanLimits, used: Used, addSeconds = 0): string | null {
  const total = used.editSeconds + Math.max(0, addSeconds);
  if (limit.editMinutes * 60 <= used.editSeconds || total > limit.editMinutes * 60) return "plan_limit_minutes";
  return null;
}
export function checkPosts(limit: PlanLimits, used: Used, adding: number): string | null {
  return used.posts + adding > limit.posts ? "plan_limit_posts" : null;
}
export const minutesLeft = (limit: PlanLimits, used: Used) => Math.max(0, Math.floor(limit.editMinutes - used.editSeconds / 60));
export const postsLeft = (limit: PlanLimits, used: Used) => Math.max(0, limit.posts - used.posts);
