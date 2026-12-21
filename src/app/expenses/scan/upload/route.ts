import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { logEvent } from "@/lib/log";
import { teacherFromRequest } from "@/lib/expenses/http";
import { MAX_EXPENSE_FILE_BYTES, ingestExpenseFile } from "@/lib/expenses/ingest";
import { detectKind } from "@/lib/expenses/split";
import { validQuad } from "@/lib/scan/geometry";
import { allowedMonth } from "@/lib/scan/month";
import { processScanPhoto } from "@/lib/scan/photo";

export const maxDuration = 60;

/** One photo from the camera, with the corners the teacher confirmed. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  let file: File | null = null;
  let corners: unknown = null;
  let month: string | null = null;
  try {
    const form = await request.formData();
    const f = form.get("file");
    file = f instanceof File ? f : null;
    corners = JSON.parse(String(form.get("corners") ?? "null"));
    month = allowedMonth(form.get("month"));
  } catch {
    return NextResponse.json({ error: "empty" }, { status: 400 });
  }
  if (!file || file.size === 0) return NextResponse.json({ error: "empty" }, { status: 400 });
  if (file.size > MAX_EXPENSE_FILE_BYTES) return NextResponse.json({ error: "too_large" }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectKind(bytes);
  if (kind === "heic") return NextResponse.json({ error: "heic" }, { status: 400 });
  if (kind !== "jpeg" && kind !== "png" && kind !== "webp") return NextResponse.json({ error: "unsupported" }, { status: 400 });

  try {
    const scan = await processScanPhoto(bytes, validQuad(corners) ? corners : null);
    const result = await ingestExpenseFile({
      teacherId: who.teacherId,
      bytes,
      fileName: file.name || "scan.jpg",
      channel: "camera",
      targetMonth: month,
      // The photo's fingerprint: the same photo saved twice is not read twice.
      prepared: { kind: "camera", pages: [{ jpeg: scan.jpeg, sha256: createHash("sha256").update(bytes).digest("hex"), label: "צילום" }] },
    });
    logEvent({ event: "expense.scan", status: result.kind, step: scan.detected ? "auto_corners" : "teacher_corners" });
    if (result.kind === "refused") return NextResponse.json({ error: result.code }, { status: 400 });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
