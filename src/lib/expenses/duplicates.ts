/**
 * Possible duplicates: the same receipt photographed twice, or sent once as a
 * photo and again inside a PDF. Compared by vendor, date, time, transaction
 * number and amount. A possible duplicate is not counted until the teacher decides.
 */

export type DupFields = {
  date: string | null;
  time: string | null;
  totalAgorot: number | null;
  vendorName: string | null;
  vendorBusinessId: string | null;
  invoiceNumber: string | null;
  transactionNumber: string | null;
};

const digits = (s: string | null) => (s ?? "").replace(/\D/g, "").replace(/^0+/, "");

export function vendorKey(name: string | null): string {
  return (name ?? "")
    .replace(/בע["״']?מ/g, "")
    .replace(/["'״׳.,\-–()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sameVendor(a: DupFields, b: DupFields): boolean | null {
  const ia = digits(a.vendorBusinessId);
  const ib = digits(b.vendorBusinessId);
  if (ia && ib) return ia === ib;
  const na = vendorKey(a.vendorName);
  const nb = vendorKey(b.vendorName);
  if (!na || !nb) return null;
  if (na === nb) return true;
  // OCR may read one letter differently: accept when most words match.
  const wa = new Set(na.split(" "));
  const shared = nb.split(" ").filter((w) => wa.has(w)).length;
  return shared / Math.max(wa.size, nb.split(" ").length) >= 0.5;
}

export function isPossibleDuplicate(a: DupFields, b: DupFields): boolean {
  if (!a.date || a.date !== b.date) return false;
  if (a.totalAgorot === null || a.totalAgorot !== b.totalAgorot) return false;

  const ta = digits(a.transactionNumber);
  const tb = digits(b.transactionNumber);
  if (ta && tb) return ta === tb;
  const na = digits(a.invoiceNumber);
  const nb = digits(b.invoiceNumber);
  if (na && nb) return na === nb;

  if (a.time && b.time && a.time !== b.time) return false;
  return sameVendor(a, b) !== false;
}
