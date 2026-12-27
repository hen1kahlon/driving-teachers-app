/** Accepts 050-1234567, +972 50 123 4567, +972 (0)50..., 03-1234567. Returns 0501234567 / 031234567, or null. */
export function israeliPhone(raw: string): string | null {
  const d = raw.replace(/\D/g, "").replace(/^(00)?9720?/, "0");
  return /^(05\d{8}|07\d{8}|0[2-9]\d{7})$/.test(d) ? d : null;
}
