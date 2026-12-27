import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { decryptWithKey, encryptBytes, encryptWithKey } from "@/lib/crypto/envelope";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";
import { runChecks, type CheckOutcome, type CheckResult } from "./checks";
import { analyzeIncomeReport } from "./registry";
import type { ParsedLine } from "./types";

export const MAX_REPORT_BYTES = 4 * 1024 * 1024; // Vercel accepts up to 4.5 MB per request

export type IngestResult =
  | { kind: "stored"; reportId: string }
  | { kind: "already_uploaded"; reportId: string }
  | { kind: "refused"; code: "not_pdf" | "too_large" | "empty" };

const money = (agorot: number | undefined) => (agorot === undefined ? null : (agorot / 100).toFixed(2));

function lineFlags(line: ParsedLine, outcome: CheckOutcome): string[] {
  const flags = new Set<string>();
  const inRows = (c: CheckResult) => c.rows?.includes(line.index) || c.pairs?.some((p) => p.includes(line.index));
  for (const c of outcome.warnings) if (inRows(c)) flags.add(c.code);
  if (line.isCredit) flags.add("credit");
  return [...flags];
}

/** So many document numbers in one question: more would make its address too long, or cut the answer at 1000 rows. */
const ASK_AT_ONCE = 200;

/** Which of these documents came in an earlier report. An unanswered question stops the upload: guessing "none" would count income twice. */
export async function importedBefore(supabase: Awaited<ReturnType<typeof createClient>>, teacherId: string, source: string, docNumbers: string[]): Promise<Set<string>> {
  const all = [...new Set(docNumbers)], known = new Set<string>();
  for (let i = 0; i < all.length; i += ASK_AT_ONCE) {
    const part = all.slice(i, i + ASK_AT_ONCE);
    // The newest first and only up to the limit: the same number may sit in several reports.
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("income_lines").select("id, doc_number").eq("teacher_id", teacherId).eq("source", source).in("doc_number", part).order("id").range(from, from + 999);
      if (error) throw new Error("db_failed");
      for (const r of data) known.add(r.doc_number);
      if (data.length < 1000) break;
    }
  }
  return known;
}

/**
 * Takes an income report file from the signed-in teacher, reads it, checks it,
 * and stores the result. `teacherId` must come from the verified session.
 */
export async function ingestIncomeReport(args: {
  teacherId: string;
  bytes: Uint8Array;
  fileName: string;
  channel: "upload" | "share" | "email";
}): Promise<IngestResult> {
  const { teacherId, bytes, channel } = args;
  if (!bytes.length) return { kind: "refused", code: "empty" };
  if (bytes.length > MAX_REPORT_BYTES) return { kind: "refused", code: "too_large" };

  const supabase = await createClient();
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const { data: existing } = await supabase
    .from("income_reports")
    .select("id")
    .eq("teacher_id", teacherId)
    .eq("file_sha256", sha256)
    .maybeSingle();
  if (existing) return { kind: "already_uploaded", reportId: existing.id };

  const first = await analyzeIncomeReport(bytes);
  if (!first.ok && first.outcome.stops[0]?.code === "not_pdf") {
    logEvent({ event: "income.upload", status: "not_pdf" });
    return { kind: "refused", code: "not_pdf" };
  }

  const key = await getOrCreateDataKey(teacherId);
  let outcome = first.outcome;
  if (first.ok) {
    // Second pass with what we know about this teacher: id number and earlier reports.
    const { data: profile, error: profileErr } = await supabase.from("teacher_profiles").select("national_id_enc").eq("user_id", teacherId).maybeSingle();
    if (profileErr) throw new Error("db_failed");
    const teacherNationalId = profile?.national_id_enc
      ? decryptWithKey(key, profile.national_id_enc, { teacherId, field: "national_id" })
      : undefined;
    outcome = runChecks(first.report, {
      teacherNationalId,
      alreadyImportedDocNumbers: await importedBefore(supabase, teacherId, first.report.source, first.report.lines.map((l) => l.docNumber)),
    });
  }

  // Store the original unchanged, encrypted, in the private bucket.
  const reportId = randomUUID();
  const path = `${teacherId}/${reportId}.pdf.enc`;
  const svc = createServiceClient();
  const { error: upErr } = await svc.storage
    .from("income-reports")
    .upload(path, encryptBytes(key, bytes, { teacherId, field: `income_file:${reportId}` }), {
      contentType: "application/octet-stream",
      upsert: false,
    });
  if (upErr) {
    logEvent({ event: "income.upload", status: "storage_failed" });
    throw new Error("storage_failed");
  }

  const report = first.ok ? first.report : null;
  const { error: repErr } = await supabase.from("income_reports").insert({
    id: reportId,
    teacher_id: teacherId,
    source: report?.source ?? null,
    status: outcome.status,
    channel,
    parser_version: report?.parserVersion ?? null,
    file_sha256: sha256,
    file_path: path,
    file_size: bytes.length,
    original_name_enc: encryptWithKey(key, args.fileName.slice(0, 200) || "report.pdf", { teacherId, field: `income_name:${reportId}` }),
    period_start: report?.period?.start ?? null,
    period_end: report?.period?.end ?? null,
    line_count: report?.lines.length ?? 0,
    total_amount: report ? money(outcome.totals.amount) : null,
    total_vat: money(outcome.totals.vat),
    total_before_vat: money(outcome.totals.beforeVat),
    checks: { stops: outcome.stops, warnings: outcome.warnings, info: outcome.info },
  });
  if (repErr) {
    await svc.storage.from("income-reports").remove([path]);
    if (repErr.code === "23505") { // the same file, sent twice at the same moment
      const { data: twin } = await supabase.from("income_reports").select("id").eq("teacher_id", teacherId).eq("file_sha256", sha256).maybeSingle();
      if (twin) return { kind: "already_uploaded", reportId: twin.id };
    }
    logEvent({ event: "income.upload", status: "db_failed", code: repErr.code });
    throw new Error("db_failed");
  }

  // Lines are stored only for a report that was not stopped.
  if (report && outcome.status !== "rejected") {
    const rows = report.lines.map((l) => {
      const ctx = (f: string) => ({ teacherId, field: `${f}:${reportId}:${l.index}` });
      const flags = lineFlags(l, outcome);
      return {
        report_id: reportId,
        teacher_id: teacherId,
        source: report.source,
        position: l.index,
        row_number: l.rowNumber ?? null,
        doc_number: l.docNumber,
        doc_type: l.docType ?? null,
        doc_date: l.date,
        doc_time: l.time ?? null,
        customer_name_enc: encryptWithKey(key, l.customerName || "-", ctx("customer_name")),
        customer_id_enc: l.customerId ? encryptWithKey(key, l.customerId, ctx("customer_id")) : null,
        description: l.description ?? null,
        quantity: l.quantity,
        payment_method: l.paymentMethod ?? null,
        vehicle: l.vehicle ?? null,
        amount_before_vat: money(l.beforeVat),
        vat: money(l.vat),
        amount: money(l.amount),
        invoice_amount: money(l.invoiceAmount),
        is_credit: l.isCredit,
        flags,
        // A line already imported from an earlier report is not counted twice.
        counted: !flags.includes("already_imported"),
      };
    });
    const { error: lineErr } = await supabase.from("income_lines").insert(rows);
    if (lineErr) {
      await supabase.from("income_reports").delete().eq("id", reportId);
      await svc.storage.from("income-reports").remove([path]);
      logEvent({ event: "income.upload", status: "lines_failed", code: lineErr.code });
      throw new Error("db_failed");
    }
  }

  await svc.from("audit_log").insert({
    actor_id: teacherId,
    teacher_id: teacherId,
    action: "income.report.uploaded",
    details: { status: outcome.status, source: report?.source ?? null, lines: report?.lines.length ?? 0, channel },
  });
  logEvent({ event: "income.upload", status: outcome.status, step: report?.source ?? "unrecognized" });
  return { kind: "stored", reportId };
}

/** Decrypts the customer names of a report's lines for the teacher's own screen. */
export async function decryptLineNames(
  teacherId: string,
  reportId: string,
  lines: { position: number; customer_name_enc: string }[],
): Promise<Map<number, string>> {
  const key = await getOrCreateDataKey(teacherId);
  return new Map(
    lines.map((l) => [l.position, decryptWithKey(key, l.customer_name_enc, { teacherId, field: `customer_name:${reportId}:${l.position}` })]),
  );
}
