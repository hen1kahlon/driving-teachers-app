import { findRule } from "@/lib/tax/rules";

type Line = { doc_date: string; source?: string; amount: string | number; vat: string | number | null; amount_before_vat: string | number | null };

/**
 * Alpha Drive prints one amount per row, without VAT. After the teacher confirmed that these amounts include VAT,
 * it is taken out by the rate in force on the day of the document. Without the confirmation, or without a verified
 * rate for that day, the line stays as it is: VAT unknown. Lines that came with their own VAT are never touched.
 */
export function withAlphaVat<T extends Line>(line: T, confirmed: boolean): T {
  if (!confirmed || line.vat !== null || line.source !== "alpha_drive") return line;
  const rate = findRule("vat_rate", line.doc_date);
  if (!rate) return line;
  const total = Math.round(Number(line.amount) * 100);
  const before = Math.round((total * 10_000) / (10_000 + rate.value));
  return { ...line, amount_before_vat: (before / 100).toFixed(2), vat: ((total - before) / 100).toFixed(2) };
}
