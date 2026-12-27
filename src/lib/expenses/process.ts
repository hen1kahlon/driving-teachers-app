import "server-only";
import { decryptBytes, decryptWithKey, encryptWithKey } from "@/lib/crypto/envelope";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";
import { evaluatePage, sureDocumentType } from "./checks";
import { isPossibleDuplicate, type DupFields } from "./duplicates";
import { BUCKET } from "./ingest";
import { getOcrSetup } from "./ocr/provider";
import type { Extraction } from "./ocr/schema";

const STALE_MS = 3 * 60 * 1000;
const money = (agorot: number | null) => (agorot === null ? null : (agorot / 100).toFixed(2));

export type ProcessResult = {
  processed: number;
  remaining: number;
  capReached: boolean;
  notConfigured: boolean;
  failed: boolean;
};

type Key = Buffer;
const encField = (key: Key, teacherId: string, pageId: string, field: string, value: string | null) =>
  value ? encryptWithKey(key, value.slice(0, 200), { teacherId, field: `expense_${field}:${pageId}` }) : null;
export const decField = (key: Key, teacherId: string, pageId: string, field: string, value: string | null) =>
  value ? decryptWithKey(key, value, { teacherId, field: `expense_${field}:${pageId}` }) : null;

/** Null when the database did not answer: "none are waiting" may be said only after it was really read. */
async function countWaiting(teacherId: string): Promise<number | null> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("expense_pages")
    .select("id", { count: "exact", head: true })
    .eq("teacher_id", teacherId)
    .in("status", ["pending", "processing"]);
  return error ? null : (count ?? 0);
}

/**
 * Reads waiting pages of the signed-in teacher, a few at a time. The phone
 * calls this again while pages remain, so no background job is needed and a
 * closed app simply resumes next time.
 */
export async function processPendingPages(
  teacherId: string,
  opts: { maxPages?: number; budgetMs?: number; realTeachersOpen: boolean },
): Promise<ProcessResult> {
  const started = Date.now();
  const result: ProcessResult = { processed: 0, remaining: 0, capReached: false, notConfigured: false, failed: false };
  const setup = getOcrSetup(opts.realTeachersOpen);
  if (!setup.provider) {
    result.notConfigured = true;
    return withRemaining(teacherId, result);
  }
  const supabase = await createClient();
  const svc = createServiceClient();
  const key = await getOrCreateDataKey(teacherId);

  const { data: profile, error: profileErr } = await supabase.from("teacher_profiles").select("national_id_enc").eq("user_id", teacherId).maybeSingle();
  if (profileErr) {
    // Without it, a document that names another customer would not be noticed.
    logEvent({ event: "expense.ocr", status: "db_failed", code: profileErr.code });
    result.failed = true;
    return withRemaining(teacherId, result);
  }
  const teacherNationalId = profile?.national_id_enc
    ? decryptWithKey(key, profile.national_id_enc, { teacherId, field: "national_id" })
    : undefined;

  while (result.processed < (opts.maxPages ?? 3) && Date.now() - started < (opts.budgetMs ?? 20_000)) {
    // Claim the next waiting page (or one stuck in "processing" for too long).
    const staleBefore = new Date(Date.now() - STALE_MS).toISOString();
    const { data: next, error: nextErr } = await supabase
      .from("expense_pages")
      .select("id, status, processing_started_at, image_path, created_at, upload_id")
      .eq("teacher_id", teacherId)
      .or(`status.eq.pending,and(status.eq.processing,processing_started_at.lt."${staleBefore}")`)
      .order("created_at", { ascending: true })
      .order("page_index", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextErr) {
      logEvent({ event: "expense.ocr", status: "db_failed", code: nextErr.code });
      result.failed = true;
      break;
    }
    if (!next) break;
    let claim = supabase
      .from("expense_pages")
      .update({ status: "processing", processing_started_at: new Date().toISOString() })
      .eq("id", next.id)
      .eq("status", next.status);
    if (next.processing_started_at) claim = claim.eq("processing_started_at", next.processing_started_at);
    const { data: claimed } = await claim.select("id").maybeSingle();
    if (!claimed) continue; // another tab took it

    // Only while it is still ours: the teacher may type the details meanwhile, and what they typed wins.
    const release = () => supabase.from("expense_pages").update({ status: "pending", processing_started_at: null }).eq("id", next.id).eq("status", "processing");

    // Monthly cap: reserve before anything is sent.
    const { data: used, error: capErr } = await supabase.rpc("reserve_ocr_page");
    if (capErr || used === -1 || used === null) {
      await release();
      result.capReached = !capErr;
      result.failed = Boolean(capErr);
      break;
    }

    // The page was not read, so it goes back to waiting and is not taken from the teacher's allowance.
    const giveBack = async () => {
      await release();
      const { error } = await svc.rpc("refund_ocr_page", { p_teacher: teacherId });
      if (error) logEvent({ event: "expense.ocr", status: "refund_failed", code: error.code });
    };

    let read: Extraction | null = null;
    let model = setup.provider.name;
    try {
      const { data: blob, error } = await svc.storage.from(BUCKET).download(next.image_path);
      if (error || !blob) throw new Error("storage_failed");
      const jpeg = decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field: `expense_page:${next.id}` });
      const outcome = await setup.provider.extract(jpeg);
      model = outcome.model;
      read = outcome.kind === "read" ? outcome.data : null;
    } catch (e) {
      await giveBack();
      logEvent({ event: "expense.ocr", status: "failed", code: e instanceof Error ? e.name : "unknown" });
      result.failed = true;
      break;
    }

    const { data: upload, error: uploadErr } = await supabase.from("expense_uploads").select("created_at, target_month").eq("id", next.upload_id).single();
    if (uploadErr) {
      // The month the teacher chose is written there. Without it the page could land in another month.
      await giveBack();
      logEvent({ event: "expense.ocr", status: "db_failed", code: uploadErr.code });
      result.failed = true;
      break;
    }
    const verdict = evaluatePage(read, {
      uploadedAt: new Date(upload.created_at),
      now: new Date(),
      teacherNationalId,
      fallbackMonth: upload.target_month,
    });

    let status: string = verdict.status;
    let duplicateOf: string | null = null;
    const flags = [...verdict.flags];
    if (verdict.status === "accepted" && read) {
      try {
        duplicateOf = await findPossibleDuplicate(teacherId, key, next.id, {
          date: verdict.docDate,
          time: verdict.docTime,
          totalAgorot: verdict.totalAgorot,
          vendorName: read.vendor_name,
          vendorBusinessId: read.vendor_business_id,
          invoiceNumber: read.invoice_number,
          transactionNumber: read.transaction_number,
        });
      } catch {
        // Without the answer a receipt could be counted twice, so it is read again later.
        await giveBack();
        logEvent({ event: "expense.ocr", status: "db_failed" });
        result.failed = true;
        break;
      }
      if (duplicateOf) {
        status = "possible_duplicate";
        flags.push("possible_duplicate");
      }
    }

    const enc = (field: string, value: string | null | undefined) => encField(key, teacherId, next.id, field, value ?? null);
    const { error: updErr } = await supabase
      .from("expense_pages")
      .update({
        status,
        processing_started_at: null,
        ocr_model: model,
        ocr_at: new Date().toISOString(),
        document_type: sureDocumentType(read),
        category: read?.category ?? null,
        doc_date: verdict.docDate,
        doc_time: verdict.docTime,
        month: verdict.month,
        total_amount: money(verdict.totalAgorot),
        vat_amount: money(verdict.vatAgorot),
        vendor_name_enc: enc("vendor", read?.vendor_name),
        vendor_business_id_enc: enc("vendor_id", read?.vendor_business_id),
        invoice_number_enc: enc("invoice", read?.invoice_number),
        // Nine digits or nothing: a number that was read wrongly must not allow a deduction.
        allocation_number_enc: enc("allocation", /^\d{9}$/.test(read?.allocation_number ?? "") ? read!.allocation_number : null),
        transaction_number_enc: enc("txn", read?.transaction_number),
        vehicle_number_enc: enc("vehicle", read?.vehicle_number),
        flags,
        duplicate_of: duplicateOf,
      })
      .eq("id", next.id)
      .eq("status", "processing");
    if (updErr) {
      await giveBack();
      logEvent({ event: "expense.ocr", status: "db_failed", code: updErr.code });
      result.failed = true;
      break;
    }
    logEvent({ event: "expense.ocr", status, step: model });
    result.processed += 1;
  }

  return withRemaining(teacherId, result);
}

async function withRemaining(teacherId: string, result: ProcessResult): Promise<ProcessResult> {
  const waiting = await countWaiting(teacherId);
  return { ...result, remaining: waiting ?? 0, failed: result.failed || waiting === null };
}

/** Looks for an earlier expense with the same date and amount, then compares vendor, time and numbers. */
async function findPossibleDuplicate(teacherId: string, key: Key, pageId: string, page: DupFields): Promise<string | null> {
  if (!page.date || page.totalAgorot === null) return null;
  const supabase = await createClient();
  const { data: candidates, error } = await supabase
    .from("expense_pages")
    .select("id, doc_date, doc_time, total_amount, vendor_name_enc, vendor_business_id_enc, invoice_number_enc, transaction_number_enc")
    .eq("teacher_id", teacherId)
    .eq("doc_date", page.date)
    .eq("total_amount", money(page.totalAgorot)!)
    .in("status", ["accepted", "possible_duplicate"])
    .neq("id", pageId)
    .order("created_at", { ascending: true });
  if (error) throw new Error("db_failed");
  for (const c of candidates) {
    const other: DupFields = {
      date: c.doc_date,
      time: c.doc_time,
      totalAgorot: Math.round(Number(c.total_amount) * 100),
      vendorName: decField(key, teacherId, c.id, "vendor", c.vendor_name_enc),
      vendorBusinessId: decField(key, teacherId, c.id, "vendor_id", c.vendor_business_id_enc),
      invoiceNumber: decField(key, teacherId, c.id, "invoice", c.invoice_number_enc),
      transactionNumber: decField(key, teacherId, c.id, "txn", c.transaction_number_enc),
    };
    if (isPossibleDuplicate(page, other)) return c.id;
  }
  return null;
}
