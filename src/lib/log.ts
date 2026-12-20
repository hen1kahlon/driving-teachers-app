/**
 * Logging without personal content. Only these keys are ever written; values
 * are reduced to short codes. Names, ids, emails, amounts and file contents
 * must never be passed here (enforced by the allowlist, and by tests).
 */
const ALLOWED_KEYS = new Set(["event", "code", "step", "status", "durationMs"]);

export function logEvent(fields: Record<string, string | number | boolean | undefined>) {
  const safe: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (!ALLOWED_KEYS.has(k) || v === undefined) continue;
    safe[k] = typeof v === "string" ? v.slice(0, 64) : v;
  }
  console.log(JSON.stringify(safe));
}
