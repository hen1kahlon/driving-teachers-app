import type { Agorot, PrintedTotal } from "./types";

/** Unifies Hebrew punctuation and spaces so labels compare reliably. */
export function normalizeText(s: string): string {
  return s
    .replace(/[״“”]/g, '"')
    .replace(/[׳‘’`]/g, "'")
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** For label matching: no spaces, no quotes, no punctuation. */
export function labelKey(s: string): string {
  return normalizeText(s).replace(/["'.:\s/\\-]/g, "");
}

const HEBREW = /[\u0590-\u05ff]/;

/** Reverses a visually-stored Hebrew string into reading order (fallback when the PDF library did not). */
export function reverseVisual(s: string): string {
  if (!HEBREW.test(s)) return s;
  return s
    .split(" ")
    .reverse()
    .map((t) => (HEBREW.test(t) ? [...t].reverse().join("") : t))
    .join(" ");
}

const MONEY = /^\(?(-)?\s*([\d,]+)(?:\.(\d+))?\s*(-)?\)?$/;

export function parseMoney(raw: string): PrintedTotal | null {
  const s = normalizeText(raw).replace(/₪|ש"ח/g, "").trim();
  const m = MONEY.exec(s);
  if (!m) return null;
  const negative = Boolean(m[1] || m[4] || (s.startsWith("(") && s.endsWith(")")));
  const whole = m[2].replace(/,/g, "");
  if (!/^\d+$/.test(whole)) return null;
  const frac = m[3] ?? "";
  const agorot = Number(whole) * 100 + Math.round(Number(`0.${frac || "0"}`) * 100);
  return { agorot: negative ? -agorot : agorot, decimals: frac.length };
}

export function parseAgorot(raw: string | undefined): Agorot | undefined {
  if (!raw) return undefined;
  return parseMoney(raw)?.agorot;
}

/** dd/mm/yyyy (or dd.mm.yy) → yyyy-mm-dd */
export function parseDate(raw: string): string | null {
  const m = /(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/.exec(raw);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  if (d < 1 || mo < 1 || mo > 12 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null; // 31/02 is not a date
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function findDates(s: string): string[] {
  const out: string[] = [];
  for (const m of s.matchAll(/\d{1,2}[/.]\d{1,2}[/.]\d{2,4}/g)) {
    const d = parseDate(m[0]);
    if (d) out.push(d);
  }
  return out;
}

export function formatShekels(agorot: Agorot): string {
  const sign = agorot < 0 ? "-" : "";
  const abs = Math.abs(agorot);
  return `${sign}${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}
