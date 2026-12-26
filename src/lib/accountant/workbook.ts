import ExcelJS from "exceljs";
import { monthLabel, periodLabel, type Period } from "./period";
import { CATEGORIES, type Category, type PeriodSummary } from "./summary";

export const CATEGORY_HE: Record<Category, string> = { fuel: "דלק", parts: "חלפים", insurance: "ביטוח", other: "אחר" };

/** One income document. No student names, no id numbers, no payment method. */
export type IncomeDocRow = {
  date: string;
  docType: string | null;
  docNumber: string;
  beforeVat: number | null; // agorot
  vat: number | null;
  total: number;
  isCredit: boolean;
  source: string; // "עדי מובייל" / "אלפא דרייב"
};

/** One expense document. `file` is its name inside the package. */
export type ExpenseDocRow = {
  date: string | null;
  month: string;
  vendor: string | null;
  vendorBusinessId: string | null;
  invoiceNumber: string | null;
  category: Category | null;
  beforeVat: number;
  vat: number;
  total: number;
  file: string;
  /** The file as the teacher uploaded it, inside the package. */
  original: string;
};

const ILS = '#,##0.00;[Red]-#,##0.00';
const money = (agorot: number | null) => (agorot === null ? null : agorot / 100);
const day = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

function header(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF7" } };
  row.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
}

export async function buildWorkbook(args: {
  period: Period;
  summary: PeriodSummary;
  incomeDocs: IncomeDocRow[];
  expenseDocs: ExpenseDocRow[];
  teacherName: string;
  /** The VAT of Alpha Drive documents was worked out from the total, by the teacher's confirmation. */
  alphaVatFromTotal?: boolean;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = args.teacherName;
  wb.created = new Date();

  // 1. Summary by month
  const sum = wb.addWorksheet("סיכום", { views: [{ rightToLeft: true }] });
  sum.addRow([`חבילה לרואה החשבון: ${periodLabel(args.period)}`]).font = { bold: true, size: 14 };
  sum.addRow([`מורה: ${args.teacherName}`]);
  sum.addRow([]);
  header(sum.addRow(["חודש", "הכנסות לפני מע\"מ", "מע\"מ הכנסות", "הכנסות כולל מע\"מ", "הוצאות לפני מע\"מ", "מע\"מ הוצאות", "הוצאות כולל מע\"מ", "הפרש (לפני מע\"מ)"]));
  const first = sum.rowCount + 1;
  for (const m of args.summary.months) {
    sum.addRow([
      monthLabel(m.month),
      money(m.income.beforeVat),
      money(m.income.vat),
      money(m.income.total),
      money(m.expenses.beforeVat),
      money(m.expenses.vat),
      money(m.expenses.total),
      money(m.income.beforeVat - m.expenses.beforeVat),
    ]);
  }
  const last = sum.rowCount;
  // The result is saved next to the formula: a preview on a phone or in the mail does not calculate, and showed an empty total.
  const totals = sum.addRow(["סה\"כ", ...["B", "C", "D", "E", "F", "G", "H"].map((c, i) => {
    let agorot = 0;
    for (let r = first; r <= last; r++) agorot += Math.round(Number(sum.getCell(r, i + 2).value ?? 0) * 100);
    return { formula: `SUM(${c}${first}:${c}${last})`, result: agorot / 100 };
  })]);
  totals.font = { bold: true };
  sum.addRow([]);
  header(sum.addRow(["הוצאות לפי סוג", "מספר מסמכים", "לפני מע\"מ", "מע\"מ", "כולל מע\"מ"]));
  for (const c of CATEGORIES) {
    const x = args.summary.expenses.byCategory[c];
    sum.addRow([CATEGORY_HE[c], x.count, money(x.beforeVat), money(x.vat), money(x.total)]);
  }
  sum.addRow([]);
  sum.addRow([`מסמכי הכנסה: ${args.summary.income.count}. מסמכי הוצאה: ${args.summary.expenses.count}.`]);
  sum.addRow(["זיכויים מופיעים בסכום שלילי. מסמכים שסומנו ככפילות לא נספרו."]);
  const unknown = args.summary.income.vatUnknown;
  if (unknown.count > 0)
    sum.addRow([`שימו לב: ב-${unknown.count} מסמכי הכנסה (סך הכול ${(unknown.total / 100).toFixed(2)} ש"ח) המע"מ לא ידוע, כי הוא לא מופיע בדוח. הם נספרו במלואם בעמודה "לפני מע"מ", והתא שלהם בגיליון ההכנסות ריק.`]).font = { bold: true, color: { argb: "FFB42318" } };
  if (args.alphaVatFromTotal)
    sum.addRow(['המע"מ של מסמכי אלפא דרייב חושב מהסכום הכולל, לפי אישור המורה שהסכומים כוללים מע"מ. הוא לא מופיע בדוח המקורי.']);
  sum.columns = [{ width: 22 }, ...Array.from({ length: 7 }, () => ({ width: 18 }))];
  sum.eachRow((row) => row.eachCell((cell) => { if (typeof cell.value === "number" || (cell.value && typeof cell.value === "object" && "formula" in cell.value)) cell.numFmt = ILS; }));
  sum.getColumn(2).numFmt = ILS;

  // 2. Income documents
  const inc = wb.addWorksheet("הכנסות", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  header(inc.addRow(["תאריך", "סוג מסמך", "מספר מסמך", "לפני מע\"מ", "מע\"מ", "כולל מע\"מ", "זיכוי", "מקור"]));
  for (const d of [...args.incomeDocs].sort((a, b) => a.date.localeCompare(b.date) || a.docNumber.localeCompare(b.docNumber))) {
    inc.addRow([day(d.date), d.docType ?? "", d.docNumber, money(d.beforeVat), money(d.vat), money(d.total), d.isCredit ? "כן" : "", d.source]);
  }
  inc.columns = [{ width: 12 }, { width: 18 }, { width: 14 }, { width: 14 }, { width: 12 }, { width: 14 }, { width: 8 }, { width: 14 }];
  for (const c of [4, 5, 6]) inc.getColumn(c).numFmt = ILS;
  inc.autoFilter = { from: "A1", to: "H1" };

  // 3. Expense documents
  const exp = wb.addWorksheet("הוצאות", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  header(exp.addRow(["תאריך", "ספק", "מספר עוסק", "מספר חשבונית", "סוג", "לפני מע\"מ", "מע\"מ", "כולל מע\"מ", "קובץ בתיקיית המסמכים", "קובץ מקור"]));
  for (const d of [...args.expenseDocs].sort((a, b) => (a.date ?? a.month).localeCompare(b.date ?? b.month))) {
    exp.addRow([day(d.date), d.vendor ?? "", d.vendorBusinessId ?? "", d.invoiceNumber ?? "", CATEGORY_HE[d.category ?? "other"], money(d.beforeVat), money(d.vat), money(d.total), d.file, d.original]);
  }
  exp.columns = [{ width: 12 }, { width: 26 }, { width: 14 }, { width: 16 }, { width: 10 }, { width: 14 }, { width: 12 }, { width: 14 }, { width: 44 }, { width: 44 }];
  for (const c of [6, 7, 8]) exp.getColumn(c).numFmt = ILS;
  exp.autoFilter = { from: "A1", to: "J1" };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
