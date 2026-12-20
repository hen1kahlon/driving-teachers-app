import { documentHasHeader, findHeader, headerText, readTable, type ColumnSpec } from "../layout";
import { findDates, parseAgorot, parseDate, parseMoney } from "../text";
import type { IncomeFormat, ParsedLine, ParsedReport, PdfText } from "../types";

type Col = "rowNumber" | "docNumber" | "date" | "docType" | "customer" | "customerId" | "description" | "beforeVat" | "vat" | "amount";

const SPEC: ColumnSpec<Col>[] = [
  { key: "rowNumber", labels: ["#"], required: true },
  { key: "docNumber", labels: ["אסמכתא"], required: true },
  { key: "date", labels: ["תאריך"], required: true },
  { key: "docType", labels: ["סוג", "סוג מסמך"] },
  { key: "customer", labels: ["לקוח", "שם לקוח"] },
  { key: "customerId", labels: ["ת.ז/ח.פ", 'ת"ז', "ת.ז"] },
  { key: "description", labels: ["תיאור"] },
  { key: "beforeVat", labels: ['לפני מע"מ'], required: true },
  { key: "vat", labels: ['מע"מ'], required: true },
  { key: "amount", labels: ['אחרי מע"מ'], required: true },
];

export const adiMobile: IncomeFormat = {
  source: "adi_mobile",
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
      const { rows, summary } = readTable(page, p + 1, header, "rowNumber", (t) => /^\d+$/.test(t));
      for (const r of rows) {
        const index = lines.length + unreadableRows.length + 1;
        const amount = parseAgorot(r.cells.amount);
        const date = r.cells.date ? parseDate(r.cells.date) : null;
        if (amount === undefined || !date || !r.cells.docNumber) {
          unreadableRows.push(index);
          continue;
        }
        const docType = r.cells.docType;
        lines.push({
          index,
          page: r.page,
          rowNumber: Number(r.cells.rowNumber),
          docNumber: r.cells.docNumber.replace(/\s/g, ""),
          docType,
          date,
          customerName: r.cells.customer ?? "",
          customerId: r.cells.customerId?.replace(/\s/g, ""),
          // The description holds an internal code, not real information: not kept.
          quantity: 1,
          beforeVat: parseAgorot(r.cells.beforeVat),
          vat: parseAgorot(r.cells.vat),
          amount,
          isCredit: amount < 0 || /זיכוי/.test(docType ?? ""),
        });
      }
      if (summary) {
        const a = summary.amount && parseMoney(summary.amount);
        const v = summary.vat && parseMoney(summary.vat);
        const b = summary.beforeVat && parseMoney(summary.beforeVat);
        printed = { ...(a ? { amount: a } : {}), ...(v ? { vat: v } : {}), ...(b ? { beforeVat: b } : {}) };
      }
    });

    return { source: "adi_mobile", parserVersion: "adi-1", teacherIdInHeader, period, lines, printed, unreadableRows };
  },
};
