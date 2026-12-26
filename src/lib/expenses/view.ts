import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";
import { decField } from "./process";

export const PAGE_COLUMNS =
  "id, upload_id, page_index, status, category, document_type, doc_date, doc_time, month, total_amount, vat_amount, flags, duplicate_of, edited_by_teacher, created_at, vendor_name_enc, vendor_business_id_enc, invoice_number_enc, transaction_number_enc, vehicle_number_enc, vat_share, is_equipment, allocation_number_enc";

export type PageRow = {
  id: string;
  upload_id: string;
  page_index: number;
  status: string;
  category: string | null;
  document_type: string | null;
  doc_date: string | null;
  doc_time: string | null;
  month: string;
  total_amount: string | number | null;
  vat_amount: string | number | null;
  flags: string[];
  duplicate_of: string | null;
  edited_by_teacher: boolean;
  created_at: string;
  vendor_name_enc: string | null;
  vendor_business_id_enc: string | null;
  invoice_number_enc: string | null;
  transaction_number_enc: string | null;
  vehicle_number_enc: string | null;
  vat_share: string | null;
  is_equipment: boolean;
  allocation_number_enc: string | null;
};

export type PageView = Omit<PageRow, `${string}_enc`> & {
  vendor: string | null;
  vendorBusinessId: string | null;
  invoiceNumber: string | null;
  transactionNumber: string | null;
  vehicle: string | null;
  allocationNumber: string | null;
};

/** Decrypts the teacher's own fields for their own screen only. */
export async function toViews(teacherId: string, rows: PageRow[]): Promise<PageView[]> {
  if (!rows.length) return [];
  const key = await getOrCreateDataKey(teacherId);
  return rows.map((r) => {
    const d = (field: string, v: string | null) => decField(key, teacherId, r.id, field, v);
    const { vendor_name_enc, vendor_business_id_enc, invoice_number_enc, transaction_number_enc, vehicle_number_enc, allocation_number_enc, ...rest } = r;
    return {
      ...rest,
      vendor: d("vendor", vendor_name_enc),
      vendorBusinessId: d("vendor_id", vendor_business_id_enc),
      invoiceNumber: d("invoice", invoice_number_enc),
      transactionNumber: d("txn", transaction_number_enc),
      vehicle: d("vehicle", vehicle_number_enc),
      allocationNumber: d("allocation", allocation_number_enc),
    };
  });
}

export async function signedInTeacher(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
}

export const fmtMoney = (n: number | string | null) =>
  n === null || n === undefined ? "" : Number(n).toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtDay = (d: string | null) => (d ? `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}` : "");
