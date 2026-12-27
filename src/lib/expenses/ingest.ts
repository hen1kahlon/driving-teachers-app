import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { encryptBytes, encryptWithKey } from "@/lib/crypto/envelope";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";
import { israelDate } from "./checks";
import { splitUpload, type SplitPage } from "./split";

export const MAX_EXPENSE_FILE_BYTES = 4 * 1024 * 1024; // Vercel accepts up to 4.5 MB per request
export const BUCKET = "expense-files";

export type ExpenseIngestResult =
  | { kind: "stored"; uploadId: string; pageIds: string[]; pages: number; toRead: number; samePages: number; skippedFiles: number }
  | { kind: "already_uploaded"; uploadId: string }
  | { kind: "refused"; code: string };

/**
 * Takes one expense file from the signed-in teacher: keeps the original
 * unchanged (encrypted), splits it into pages and queues each new page for
 * OCR. A page already uploaded before (same fingerprint) is not read again.
 * `teacherId` must come from the verified session.
 */
export async function ingestExpenseFile(args: {
  teacherId: string;
  bytes: Uint8Array;
  fileName: string;
  channel: "upload" | "share" | "camera";
  /** Pages already prepared by the caller (smart scan); otherwise the file is split here. */
  prepared?: { kind: string; pages: SplitPage[] };
  /** YYYY-MM-01: month for pages whose document has no readable date (chosen when scanning). */
  targetMonth?: string | null;
}): Promise<ExpenseIngestResult> {
  const { teacherId, bytes, channel } = args;
  if (!bytes.length) return { kind: "refused", code: "empty" };
  if (bytes.length > MAX_EXPENSE_FILE_BYTES) return { kind: "refused", code: "too_large" };

  const supabase = await createClient();
  const fileSha = createHash("sha256").update(bytes).digest("hex");
  const { data: existing } = await supabase
    .from("expense_uploads")
    .select("id")
    .eq("teacher_id", teacherId)
    .eq("file_sha256", fileSha)
    .maybeSingle();
  if (existing) return { kind: "already_uploaded", uploadId: existing.id };

  const split = args.prepared ? ({ ok: true, skipped: 0, ...args.prepared } as const) : await splitUpload(bytes, args.fileName);
  if (!split.ok) {
    logEvent({ event: "expense.upload", status: "refused", code: split.code });
    return { kind: "refused", code: split.code };
  }

  // Pages this teacher already has, by fingerprint.
  const shas = [...new Set(split.pages.map((p) => p.sha256))];
  const { data: known, error: knownErr } = await supabase
    .from("expense_pages")
    .select("id, page_sha256")
    .eq("teacher_id", teacherId)
    .in("page_sha256", shas)
    .order("created_at", { ascending: true });
  if (knownErr) throw new Error("db_failed"); // without the answer a page could be counted twice
  const firstBySha = new Map<string, string>();
  for (const k of known) if (!firstBySha.has(k.page_sha256)) firstBySha.set(k.page_sha256, k.id);

  const key = await getOrCreateDataKey(teacherId);
  const svc = createServiceClient();
  const uploadId = randomUUID();
  const originalPath = `${teacherId}/${uploadId}/original.enc`;
  const written: string[] = [];
  const cleanup = async () => {
    if (written.length) await svc.storage.from(BUCKET).remove(written);
  };

  try {
    const put = async (path: string, data: Uint8Array, field: string) => {
      const { error } = await svc.storage
        .from(BUCKET)
        .upload(path, encryptBytes(key, data, { teacherId, field }), { contentType: "application/octet-stream", upsert: false });
      if (error) throw new Error("storage_failed");
      written.push(path);
    };
    await put(originalPath, bytes, `expense_file:${uploadId}`);

    const { error: upErr } = await supabase.from("expense_uploads").insert({
      id: uploadId,
      teacher_id: teacherId,
      channel,
      file_kind: split.kind,
      file_sha256: fileSha,
      file_path: originalPath,
      file_size: bytes.length,
      original_name_enc: encryptWithKey(key, args.fileName.slice(0, 200) || "file", { teacherId, field: `expense_name:${uploadId}` }),
      page_count: split.pages.length,
      skipped_files: split.skipped,
      target_month: args.targetMonth ?? null,
    });
    if (upErr) throw new Error(`db_failed:${upErr.code}`);

    const month = args.targetMonth ?? `${israelDate(new Date()).slice(0, 7)}-01`;
    const rows = [];
    let samePages = 0;
    for (const [i, page] of split.pages.entries()) {
      const id = randomUUID();
      const imagePath = `${teacherId}/${uploadId}/p${i + 1}.jpg.enc`;
      await put(imagePath, page.jpeg, `expense_page:${id}`);
      const earlier = firstBySha.get(page.sha256);
      if (earlier) samePages += 1;
      else firstBySha.set(page.sha256, id); // the same page twice inside one file
      rows.push({
        id,
        teacher_id: teacherId,
        upload_id: uploadId,
        page_index: i + 1,
        page_sha256: page.sha256,
        image_path: imagePath,
        status: earlier ? "duplicate" : "pending",
        duplicate_of: earlier ?? null,
        flags: earlier ? ["same_page"] : [],
        month,
      });
    }
    const { error: pageErr } = await supabase.from("expense_pages").insert(rows);
    if (pageErr) {
      await supabase.from("expense_uploads").delete().eq("id", uploadId);
      throw new Error(`db_failed:${pageErr.code}`);
    }

    await svc.from("audit_log").insert({
      actor_id: teacherId,
      teacher_id: teacherId,
      action: "expense.file.uploaded",
      details: { kind: split.kind, pages: rows.length, same_pages: samePages, channel },
    });
    logEvent({ event: "expense.upload", status: "stored", step: split.kind });
    return { kind: "stored", uploadId, pageIds: rows.map((r) => r.id), pages: rows.length, toRead: rows.length - samePages, samePages, skippedFiles: split.skipped };
  } catch (e) {
    await cleanup();
    logEvent({ event: "expense.upload", status: "failed", code: e instanceof Error ? e.message : "unknown" });
    throw e;
  }
}
