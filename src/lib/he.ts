/** "דוח אחד" / "3 דוחות". The caller gives the whole phrase for one, because verbs change too. */
export const qty = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/** How long, in words: דקה אחת, 12 דקות, שעתיים, 3 ימים. */
export function durationText(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return qty(m, "דקה אחת", "דקות");
  const h = Math.round(m / 60);
  if (h < 48) return h === 2 ? "שעתיים" : qty(h, "שעה אחת", "שעות");
  const d = Math.round(m / 1440);
  return d === 2 ? "יומיים" : `${d} ימים`;
}
