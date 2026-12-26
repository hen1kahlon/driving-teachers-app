/**
 * An amount as a person types it: 1234.5, 1,234.50, ₪ 1,234. Returns null when it is not clear what was meant
 * (for example 1,2 or 12,50), so the teacher is asked instead of us guessing.
 */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/[\s₪\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/^[\u2212\u2013]/, "-");
  if (!/^-?(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ""));
  return Math.abs(n) < 1_000_000 ? n : null;
}
