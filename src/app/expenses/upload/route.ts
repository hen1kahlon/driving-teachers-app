import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { ingestExpenseFile } from "@/lib/expenses/ingest";

export const maxDuration = 60;

/** One file per request; the page sends several files one after another. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  let file: File | null = null;
  try {
    const f = (await request.formData()).get("file");
    file = f instanceof File ? f : null;
  } catch {
    return NextResponse.json({ error: "empty" }, { status: 400 });
  }
  if (!file || file.size === 0) return NextResponse.json({ error: "empty" }, { status: 400 });
  try {
    const result = await ingestExpenseFile({
      teacherId: who.teacherId,
      bytes: new Uint8Array(await file.arrayBuffer()),
      fileName: file.name,
      channel: "upload",
    });
    if (result.kind === "refused") return NextResponse.json({ error: result.code }, { status: 400 });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
