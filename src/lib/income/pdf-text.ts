import { loadPdfJs } from "@/lib/pdf";
import { normalizeText } from "./text";
import type { PdfText } from "./types";

/**
 * Reads the text layer of a PDF with its positions. Runs locally (PDF.js);
 * the file is never sent to any outside service.
 * Throws "not_pdf" when the bytes are not a readable PDF. Any other error is a
 * fault on our side and must not be shown as a problem with the teacher's file.
 */
export async function extractPdfText(bytes: Uint8Array): Promise<PdfText> {
  if (bytes.length < 5 || Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
    throw new Error("not_pdf");
  }
  const { getDocument } = await loadPdfJs();
  const task = getDocument({
      data: new Uint8Array(bytes),
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0,
    });
  let doc;
  try {
    doc = await task.promise;
  } catch {
    await task.destroy();
    throw new Error("not_pdf");
  }
  const pages: PdfText["pages"] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: PdfText["pages"][number]["items"] = [];
      for (const raw of content.items) {
        if (!("str" in raw)) continue;
        const text = normalizeText(raw.str);
        if (!text || raw.height < 2) continue;
        const x0 = raw.transform[4];
        items.push({ text, x0, x1: x0 + raw.width, y: vp.height - raw.transform[5], h: raw.height });
      }
      pages.push({ width: vp.width, height: vp.height, items });
    }
  } finally {
    await task.destroy();
  }
  return { pages };
}
