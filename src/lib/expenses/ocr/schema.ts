/**
 * What we ask the OCR model to return for one page, and the instructions it gets.
 * Kept free of app imports so the model comparison script can load it directly.
 */
import { z } from "zod";

export const CATEGORIES = ["fuel", "parts", "insurance", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const DOCUMENT_TYPES = ["tax_invoice", "tax_invoice_receipt", "receipt", "credit_note", "other"] as const;

export const extractionSchema = z.object({
  readable: z.boolean().describe("false if the page is too blurry, cut or damaged to read the total and the date"),
  is_expense_document: z.boolean().describe("true for a receipt, invoice or credit note; false for anything else"),
  document_type: z.enum(DOCUMENT_TYPES).describe("by the title printed on the document: חשבונית מס / קבלה or חשבונית מס קבלה = tax_invoice_receipt, also when its number is titled מס' קבלה; חשבונית מס = tax_invoice; קבלה without the words חשבונית מס = receipt; חשבונית זיכוי = credit_note"),
  vendor_name: z.string().nullable().describe("the business that issued the document, as printed, in Hebrew if printed in Hebrew"),
  vendor_business_id: z.string().nullable().describe("the issuer's ח.פ / ע.מ / עוסק מורשה number, digits only"),
  date: z.string().nullable().describe("document date as YYYY-MM-DD; Israeli documents print DD/MM/YYYY"),
  time: z.string().nullable().describe("time printed on the document as HH:MM, or null"),
  total_amount: z.number().nullable().describe("final amount paid including VAT, in shekels; negative for a credit note"),
  vat_amount: z.number().nullable().describe("VAT amount as printed; 0 if the document says it is exempt from VAT; null if not printed"),
  amount_before_vat: z.number().nullable(),
  invoice_number: z.string().nullable().describe("invoice or receipt number (מס' חשבונית / קבלה)"),
  allocation_number: z.string().nullable().describe("Tax Authority allocation number (מספר הקצאה), 9 digits, only when printed with that title; otherwise null"),
  transaction_number: z.string().nullable().describe("card transaction or reference number (מס' עסקה / אסמכתא), or null"),
  category: z.enum(CATEGORIES).describe("fuel = fuel station; parts = garage, spare parts, tyres, repairs; insurance; other"),
  vehicle_number: z.string().nullable().describe("vehicle licence plate printed on the document, as printed, or null"),
  customer_business_ids: z.array(z.string()).describe("ID / business numbers printed in the customer field (לכבוד / התקבל מאת), digits only"),
});

export type Extraction = z.infer<typeof extractionSchema>;

export const OCR_INSTRUCTIONS = `You read one scanned page from an Israeli driving teacher's business expenses.
The page is usually in Hebrew. It may be a fuel receipt, a tax invoice, a receipt, a screenshot of one, or something else.
Read only what is printed on this page. Do not guess values that are not printed: use null.
Amounts are in shekels; return plain numbers without currency signs or thousands separators.
If the page holds more than one document, read the largest one.
If you cannot read the total or the date with confidence, set readable to false.`;
