import { documentHasHeader, findHeader, headerText, readTable, type ColumnSpec } from "../layout";
import { findDates, parseAgorot, parseDate, parseMoney } from "../text";
import type { IncomeFormat, ParsedLine, ParsedReport, PdfText } from "../types";

type Col =
  | "date"
  | "time"
  | "description"
  | "payer"
  | "payerId"
  | "paymentMethod"
  | "docType"
  | "docNumber"
  | "teacher"
  | "vehicle"
  | "invoiceAmount"
  | "paid";

const SPEC: ColumnSpec<Col>[] = [
  { key: "date", labels: ["תאריך"], required: true },
  { key: "time", labels: ["שעה"] },
  { key: "description", labels: ["בעבור"], required: true },
  { key: "payer", labels: ["המשלם", "משלם"], required: true },
  { key: "payerId", labels: ['ת"ז', "ת.ז"] },
  { key: "paymentMethod", labels: ["א.תשלום", "אמצעי תשלום"], required: true },
  { key: "docType", labels: ["מסמך", "סוג מסמך"] },
  { key: "docNumber", labels: ["מס' מסמך", "מספר מסמך"], required: true },
  { key: "teacher", labels: ["מורה"] },
  { key: "vehicle", labels: ["רכב"] },
  { key: "invoiceAmount", labels: ["חשבונית מס", "סכום חשבונית מס"], required: true },
  { key: "paid", labels: ["שולם", "סכום ששולם"], required: true },
];

const DATE = /^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/;

export const alphaDrive: IncomeFormat = {
  source: "alpha_drive",
  detect: (doc) => documentHasHeader(doc.pages, SPEC),
  parse(doc: PdfText): ParsedReport {
    const lines: ParsedLine[] = [];
    const unreadableRows: number[] = [];
    let printed: ParsedReport["printed"] = {};
    let teacherIdInHeader: string | undefined;
    let period: ParsedReport["period"];

    doc.pages.forEach((page, p) => {
      const header = findHeader(page, SPEC);
      if (!header) return;
      if (!teacherIdInHeader && !period) {
        const top = headerText(page, header.y, header.reversed);
        teacherIdInHeader = /\b\d{9}\b/.exec(top)?.[0];
        const dates = findDates(top).sort();
        if (dates.length >= 2) period = { start: dates[0], end: dates[dates.length - 1] };
      }
      const { rows, summary } = readTable(page, p + 1, header, "date", (t) => DATE.test(t));
      for (const r of rows) {
        const index = lines.length + unreadableRows.length + 1;
        const paid = parseAgorot(r.cells.paid);
        const date = r.cells.date ? parseDate(r.cells.date) : null;
        if (paid === undefined || !date || !r.cells.docNumber) {
          unreadableRows.push(index);
          continue;
        }
        const description = r.cells.description ?? "";
        // "6× לימוד נהיגה" (the multiplication sign may come out on either side)
        const qty = /(\d+)\s*[×xX*]|[×xX*]\s*(\d+)/.exec(description);
        lines.push({
          index,
          page: r.page,
          docNumber: r.cells.docNumber.replace(/\s/g, ""),
          docType: r.cells.docType,
          date,
          time: r.cells.time,
          customerName: r.cells.payer ?? "",
          customerId: r.cells.payerId?.replace(/\s/g, ""),
          description,
          quantity: qty ? Number(qty[1] ?? qty[2]) : 1,
          paymentMethod: r.cells.paymentMethod,
          vehicle: r.cells.vehicle,
          amount: paid,
          invoiceAmount: parseAgorot(r.cells.invoiceAmount),
          isCredit: paid < 0 || /זיכוי/.test(r.cells.docType ?? ""),
        });
      }
      if (summary) {
        const a = summary.paid && parseMoney(summary.paid);
        const i = summary.invoiceAmount && parseMoney(summary.invoiceAmount);
        printed = { ...(a ? { amount: a } : {}), ...(i ? { invoiceAmount: i } : {}) };
      }
    });

    return { source: "alpha_drive", parserVersion: "alpha-1", teacherIdInHeader, period, lines, printed, unreadableRows };
  },
};
