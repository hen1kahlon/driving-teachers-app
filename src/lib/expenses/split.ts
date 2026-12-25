/**
 * Turns one uploaded file (PDF, photo, screenshot or ZIP) into page images.
 * Everything runs locally: PDF pages are drawn with PDF.js, images are
 * resized with sharp. Nothing here talks to an outside service.
 */
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import sharp from "sharp";
import { loadPdfJs } from "@/lib/pdf";

export const MAX_PAGES_PER_FILE = 30;
const MAX_ZIP_ENTRIES = 40;
const MAX_UNZIPPED_BYTES = 30 * 1024 * 1024;
/** Images are sent to OCR at most this size (keeps each page near one cent). */
const MAX_EDGE = 2000;
const MAX_VISUAL_TOKENS = 2400;

export type FileKind = "pdf" | "jpeg" | "png" | "webp" | "heic" | "zip" | "unknown";

export type SplitPage = {
  /** Normalized JPEG: upright, resized, without metadata (no GPS, no device). */
  jpeg: Buffer;
  /** Fingerprint used to skip a page that was already uploaded. */
  sha256: string;
  /** Where it came from inside the file, e.g. "עמוד 2" or "קבלה.jpg". Stays on the server. */
  label: string;
};

export type SplitResult =
  | { ok: true; kind: FileKind; pages: SplitPage[]; skipped: number }
  | { ok: false; code: "unsupported" | "heic" | "too_many_pages" | "zip_too_big" | "unreadable_pdf" | "empty" };

export function detectKind(b: Uint8Array): FileKind {
  const ascii = (s: number, e: number) => Buffer.from(b.subarray(s, e)).toString("latin1");
  if (b.length < 12) return "unknown";
  if (ascii(0, 5) === "%PDF-") return "pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp" && /^(heic|heix|hevc|mif1|msf1|heif)$/.test(ascii(8, 12))) return "heic";
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return "zip";
  return "unknown";
}

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Largest size that keeps the image under the visual-token budget. */
export function targetSize(w: number, h: number): { width: number; height: number } {
  let scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const tokens = (s: number) => Math.ceil((w * s) / 28) * Math.ceil((h * s) / 28);
  while (tokens(scale) > MAX_VISUAL_TOKENS) scale *= 0.97;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

async function normalizeImage(input: Uint8Array): Promise<Buffer> {
  const img = sharp(input, { failOn: "error", limitInputPixels: 80_000_000 }).rotate(); // apply EXIF orientation
  const meta = await img.metadata();
  const upright = meta.orientation && meta.orientation >= 5;
  const w = (upright ? meta.height : meta.width) ?? 1;
  const h = (upright ? meta.width : meta.height) ?? 1;
  const size = targetSize(w, h);
  // sharp drops EXIF/GPS by default when writing.
  return img.resize(size.width, size.height, { fit: "fill" }).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
}

async function renderPdf(bytes: Uint8Array, labelPrefix: string, room: number): Promise<SplitPage[] | "too_many_pages" | "unreadable_pdf"> {
  const { getDocument } = await loadPdfJs();
  const { createCanvas } = await import("@napi-rs/canvas");
  const task = getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  let doc;
  try {
    doc = await task.promise;
  } catch {
    await task.destroy();
    return "unreadable_pdf";
  }
  try {
    if (doc.numPages > room) return "too_many_pages";
    const pages: SplitPage[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const base = page.getViewport({ scale: 1 });
      // Render at about 2000 px on the long edge, then let normalizeImage size it for OCR.
      const scale = Math.min(4, MAX_EDGE / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // @napi-rs/canvas implements the canvas API PDF.js needs in Node.
      await page.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
      const jpeg = await normalizeImage(await canvas.encode("png"));
      pages.push({ jpeg, sha256: sha(jpeg), label: `${labelPrefix}עמוד ${p}` });
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

async function splitOne(bytes: Uint8Array, name: string, room: number, insideZip: boolean): Promise<SplitResult> {
  const kind = detectKind(bytes);
  const prefix = insideZip ? `${name}, ` : "";
  switch (kind) {
    case "jpeg":
    case "png":
    case "webp": {
      try {
        const jpeg = await normalizeImage(bytes);
        // For a photo the fingerprint is of the original bytes: the same photo sent twice is skipped.
        return { ok: true, kind, pages: [{ jpeg, sha256: sha(bytes), label: insideZip ? name : "תמונה" }], skipped: 0 };
      } catch {
        return { ok: false, code: "unsupported" };
      }
    }
    case "pdf": {
      const r = await renderPdf(bytes, prefix, room);
      if (typeof r === "string") return { ok: false, code: r };
      return { ok: true, kind, pages: r, skipped: 0 };
    }
    case "heic":
      return { ok: false, code: "heic" };
    case "zip":
      if (insideZip) return { ok: false, code: "unsupported" };
      return splitZip(bytes);
    default:
      return { ok: false, code: "unsupported" };
  }
}

function splitZipEntries(bytes: Uint8Array): Record<string, Uint8Array> | "zip_too_big" | "unsupported" {
  let total = 0;
  let count = 0;
  try {
    return unzipSync(bytes, {
      filter: (f) => {
        const base = f.name.split("/").pop() ?? "";
        if (f.name.endsWith("/") || f.name.startsWith("__MACOSX/") || base.startsWith(".")) return false;
        count += 1;
        total += f.originalSize;
        if (count > MAX_ZIP_ENTRIES || total > MAX_UNZIPPED_BYTES) throw new Error("zip_too_big");
        return true;
      },
    });
  } catch (e) {
    return e instanceof Error && e.message === "zip_too_big" ? "zip_too_big" : "unsupported";
  }
}

async function splitZip(bytes: Uint8Array): Promise<SplitResult> {
  const entries = splitZipEntries(bytes);
  if (typeof entries === "string") return { ok: false, code: entries };
  const pages: SplitPage[] = [];
  let skipped = 0;
  for (const name of Object.keys(entries).sort()) {
    const data = entries[name];
    if (data.length > MAX_UNZIPPED_BYTES) return { ok: false, code: "zip_too_big" };
    const r = await splitOne(data, name.split("/").pop() ?? name, MAX_PAGES_PER_FILE - pages.length, true);
    if (!r.ok) {
      if (r.code === "too_many_pages") return r;
      skipped += 1; // a file we can't read inside the ZIP is counted and reported, not fatal
      continue;
    }
    pages.push(...r.pages);
    if (pages.length > MAX_PAGES_PER_FILE) return { ok: false, code: "too_many_pages" };
  }
  if (!pages.length) return { ok: false, code: skipped ? "unsupported" : "empty" };
  return { ok: true, kind: "zip", pages, skipped };
}

export async function splitUpload(bytes: Uint8Array, fileName: string): Promise<SplitResult> {
  if (!bytes.length) return { ok: false, code: "empty" };
  return splitOne(bytes, fileName, MAX_PAGES_PER_FILE, false);
}
