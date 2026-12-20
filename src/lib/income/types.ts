/** Amounts are kept in agorot (integer) to avoid floating-point errors. */
export type Agorot = number;

export type IncomeSource = "adi_mobile" | "alpha_drive";

export interface TextItem {
  text: string;
  x0: number;
  x1: number;
  /** Baseline, measured from the top of the page. */
  y: number;
  h: number;
}

export interface PdfPage {
  width: number;
  height: number;
  items: TextItem[];
}

export interface PdfText {
  pages: PdfPage[];
}

export interface PrintedTotal {
  agorot: Agorot;
  /** Digits after the decimal point as printed (Adi Mobile prints 1). */
  decimals: number;
}

export interface ParsedLine {
  /** 1-based position in the report. */
  index: number;
  page: number;
  /** The "#" column (Adi Mobile only). */
  rowNumber?: number;
  docNumber: string;
  docType?: string;
  date: string; // yyyy-mm-dd
  time?: string;
  customerName: string;
  customerId?: string;
  description?: string;
  quantity: number;
  paymentMethod?: string;
  vehicle?: string;
  beforeVat?: Agorot;
  vat?: Agorot;
  /** Amount after VAT (Adi Mobile) or amount paid (Alpha Drive). */
  amount: Agorot;
  /** Invoice amount (Alpha Drive). */
  invoiceAmount?: Agorot;
  isCredit: boolean;
}

export interface ParsedReport {
  source: IncomeSource;
  parserVersion: string;
  teacherIdInHeader?: string;
  period?: { start: string; end: string };
  lines: ParsedLine[];
  printed: Partial<Record<"amount" | "vat" | "beforeVat" | "invoiceAmount", PrintedTotal>>;
  /** Rows that had an anchor but could not be read completely (1-based indexes). */
  unreadableRows: number[];
}

export interface IncomeFormat {
  source: IncomeSource;
  /** True when the PDF carries this format's required column titles. */
  detect(doc: PdfText): boolean;
  parse(doc: PdfText): ParsedReport;
}
