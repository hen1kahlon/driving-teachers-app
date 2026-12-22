import { createHmac, randomInt } from "node:crypto";

export const SCOPES = ["expenses", "income", "accountant"] as const;
export type Scope = (typeof SCOPES)[number];
export const SCOPE_HE: Record<Scope, string> = {
  expenses: "הוצאות",
  income: "דוחות הכנסות (בלי שמות ות\"ז תלמידים)",
  accountant: "חבילות לרואה החשבון (סטטוס בלבד)",
};
export const DURATIONS = [15, 30, 60] as const;

export type GrantRow = {
  code_expires_at: string;
  redeemed_at: string | null;
  access_expires_at: string | null;
  revoked_at: string | null;
};
export type GrantState = "waiting" | "active" | "ended" | "revoked" | "code_expired";

/** Eight digits, from a cryptographic source. */
export function generateCode(): string {
  return String(randomInt(0, 100_000_000)).padStart(8, "0");
}

/** Spaces and dashes are accepted when the code is typed or read aloud. */
export function normalizeCode(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{8}$/.test(digits) ? digits : null;
}

/** Only this hash is stored. The key is server-only; without it the hash can't be brute-forced from a leaked table. */
export function hashCode(code: string, key: string): string {
  return createHmac("sha256", key).update(`support-code:${code}`).digest("hex");
}

export function formatCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

export function grantState(g: GrantRow, now = new Date()): GrantState {
  if (g.revoked_at) return "revoked";
  if (!g.redeemed_at) return new Date(g.code_expires_at) > now ? "waiting" : "code_expired";
  return g.access_expires_at && new Date(g.access_expires_at) > now ? "active" : "ended";
}

export function parseScopes(values: string[]): Scope[] {
  const picked = SCOPES.filter((s) => values.includes(s));
  return picked;
}

export function parseDuration(v: string | null): number {
  const n = Number(v);
  return (DURATIONS as readonly number[]).includes(n) ? n : 30;
}

/** Audit details may carry only these keys. Never names, amounts, ids of students or file contents. */
const AUDIT_KEYS = new Set(["grant_id", "scope", "scopes", "month", "count", "duration_minutes", "reason"]);
export function safeAuditDetails(d: Record<string, unknown>): Record<string, string | number | string[]> {
  const out: Record<string, string | number | string[]> = {};
  for (const [k, v] of Object.entries(d)) {
    if (!AUDIT_KEYS.has(k)) continue;
    if (typeof v === "number") out[k] = v;
    else if (typeof v === "string") out[k] = v.slice(0, 64);
    else if (Array.isArray(v) && v.every((x) => typeof x === "string")) out[k] = (v as string[]).slice(0, 5).map((x) => x.slice(0, 32));
  }
  return out;
}
