import type { CheckResult } from "./checks";
import { formatShekels } from "./text";

const rowsText = (rows?: number[]) =>
  rows && rows.length === 1 ? ` (שורה ${rows[0]})` : rows && rows.length ? ` (שורות ${rows.slice(0, 12).join(", ")}${rows.length > 12 ? " ועוד" : ""})` : "";

const COLUMN_HE: Record<string, string> = {
  amount: "הסכום הכולל",
  vat: 'המע"מ',
  beforeVat: 'הסכום לפני מע"מ',
  invoiceAmount: "סכום החשבוניות",
};

/** Plain Hebrew for every check result. */
export function checkMessage(c: CheckResult): string {
  switch (c.code) {
    case "total_mismatch":
      return `${COLUMN_HE[c.column ?? ""] ?? "הסכום"} לא מסתדר: לפי השורות ${formatShekels(c.computed ?? 0)} ₪, ובשורת הסיכום ${formatShekels(c.printed ?? 0)} ₪. לא קלטנו את הדוח כדי לא לטעות.`;
    case "unknown_format":
      return "הקובץ לא נראה כמו דוח הכנסות של עדי מובייל או אלפא דרייב. לא קלטנו ממנו כלום.";
    case "ambiguous_format":
      return "לא הצלחנו לקבוע מאיזו תוכנה הדוח. לא קלטנו ממנו כלום.";
    case "no_text_layer":
      return "זה נראה כמו קובץ סרוק (תמונה). דוח הכנסות צריך להגיע כקובץ PDF שהתוכנה הפיקה, לא כצילום.";
    case "not_pdf":
      return "זה לא קובץ PDF.";
    case "no_rows":
      return "לא נמצאו שורות בדוח.";
    case "unreadable_rows":
      return `לא הצלחנו לקרוא חלק מהשורות${rowsText(c.rows)}.`;
    case "no_summary_row":
      return "לא נמצאה שורת סיכום, אז לא היה עם מה להשוות את הסכום.";
    case "row_vat_mismatch":
      return `בחלק מהשורות לפני מע"מ ועוד מע"מ לא שווה לסכום${rowsText(c.rows)}.`;
    case "paid_differs_from_invoice":
      return `בחלק מהשורות הסכום ששולם שונה מסכום החשבונית${rowsText(c.rows)}.`;
    case "duplicate_doc_number":
      return `אותו מספר מסמך מופיע יותר מפעם אחת${rowsText(c.rows)}.`;
    case "possible_duplicate":
      return `כפילות אפשרית: אותו תלמיד, באותו יום ובאותו סכום (${(c.pairs ?? []).map(([a, b]) => `${a} ו-${b}`).join(", ")}). בדרך כלל זה תקין, למשל שיעור כפול.`;
    case "row_number_gap":
      return "המספור של השורות בדוח לא רציף.";
    case "doc_number_gap":
      return `יש ${c.count} פערים במספרי המסמכים. זה רגיל, כי המספור משותף לכל המסמכים בתוכנה.`;
    case "doc_number_out_of_order":
      return `מספרי מסמך לא לפי הסדר${rowsText(c.rows)}.`;
    case "date_out_of_period":
      return `תאריך מחוץ לתקופת הדוח${rowsText(c.rows)}.`;
    case "teacher_id_mismatch":
      return "מספר הת.ז/ח.פ בכותרת הדוח שונה מזה שבפרופיל שלך. אולי זה דוח של מורה אחר?";
    case "already_imported":
      return `שורות שכבר נקלטו מדוח קודם, ולא נספרות שוב${rowsText(c.rows)}.`;
    case "credits":
      return `זיכויים: ${formatShekels(c.computed ?? 0)} ₪${rowsText(c.rows)}. הם כבר מקוזזים מהסכום הכולל.`;
    case "summary_rounded":
      return "שורת הסיכום בדוח מעוגלת. בדקנו מול הסכום המדויק של השורות, והוא מתאים.";
  }
}

export const UPLOAD_ERRORS: Record<string, string> = {
  not_pdf: "זה לא קובץ PDF. צריך להעלות את דוח ההכנסות שהתוכנה הפיקה, כקובץ PDF.",
  too_large: "הקובץ גדול מדי (עד 4MB).",
  empty: "לא נבחר קובץ.",
  failed: "ההעלאה לא הצליחה. נסה/י שוב בעוד רגע.",
};

export const SOURCE_HE = { adi_mobile: "עדי מובייל", alpha_drive: "אלפא דרייב" } as const;
const STATUS_HE = { accepted: "נקלט", needs_review: "נקלט, כדאי להציץ", rejected: "לא נקלט" } as const;

/** What the badge says. Once the teacher has checked the report it no longer asks for attention. */
export function reportBadge(r: { status: string; reviewed_at: string | null }): { className: string; text: string } {
  if (r.status === "needs_review" && r.reviewed_at) return { className: "badge accepted", text: "נקלט ונבדק" };
  return { className: `badge ${r.status}`, text: STATUS_HE[r.status as keyof typeof STATUS_HE] };
}
