/**
 * OCR answers for the invented sample files in tests/fixtures/expenses, so
 * tests and local screenshots run without an API key and without cost.
 * Answers are matched by the fingerprint of the page image. These answers are
 * the expected values from expected.json, NOT recordings of a real model.
 * Camera scans can't be matched by fingerprint (the result depends on where
 * the teacher put the corners), so the sample scan photos are matched by
 * looking alike: a small grey thumbnail close to the sample processed with its
 * true corners. A page that is not one of the samples comes back as unreadable.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { processScanPhoto } from "../../scan/photo";
import type { Quad } from "../../scan/geometry";
import { splitUpload } from "../split";
import type { OcrProvider } from "./anthropic";
import type { Extraction } from "./schema";

type Expected = Partial<Extraction> & { readable?: boolean; same_bytes_as?: string; entry?: string; duplicate_of?: string };

export function expectedToExtraction(e: Expected): Extraction {
  if (e.readable === false) {
    return {
      readable: false, is_expense_document: true, document_type: "other", vendor_name: null, vendor_business_id: null,
      date: null, time: null, total_amount: null, vat_amount: null, amount_before_vat: null, invoice_number: null,
      allocation_number: null, transaction_number: null, category: "other", vehicle_number: null, customer_business_ids: [],
    };
  }
  return {
    readable: true,
    is_expense_document: true,
    document_type: e.document_type ?? "receipt",
    vendor_name: e.vendor_name ?? null,
    vendor_business_id: e.vendor_business_id ?? null,
    date: e.date ?? null,
    time: e.time ?? null,
    total_amount: e.total_amount ?? null,
    vat_amount: e.vat_amount ?? null,
    amount_before_vat: e.amount_before_vat ?? null,
    invoice_number: e.invoice_number ?? null,
    allocation_number: e.allocation_number ?? null,
    transaction_number: e.transaction_number ?? null,
    category: e.category ?? "other",
    vehicle_number: e.vehicle_number ?? null,
    customer_business_ids: e.customer_business_ids ?? [],
  };
}

// Not part of the deployed app: the ignore comment keeps the bundler from tracing the whole project.
export const FIXTURE_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), "tests", "fixtures", "expenses");

/** Every sample page with its expected answer, in upload order. */
export async function loadFixturePages(dir = FIXTURE_DIR) {
  const expected = JSON.parse(readFileSync(/* turbopackIgnore: true */ path.join(dir, "expected.json"), "utf8")) as Record<string, Expected[]>;
  const out: { file: string; index: number; jpeg: Buffer; sha256: string; expected: Expected }[] = [];
  for (const [file, pages] of Object.entries(expected)) {
    const split = await splitUpload(readFileSync(/* turbopackIgnore: true */ path.join(dir, file)), file);
    if (!split.ok) throw new Error(`fixture ${file} did not split: ${split.code}`);
    if (split.pages.length !== pages.length) throw new Error(`fixture ${file}: ${split.pages.length} pages, expected ${pages.length}`);
    split.pages.forEach((p, i) => {
      out.push({ file, index: i + 1, jpeg: p.jpeg, sha256: createHash("sha256").update(p.jpeg).digest("hex"), expected: pages[i] });
    });
  }
  return out;
}

const THUMB = { width: 24, height: 32 };

/** Tiny grey thumbnail used to tell whether two flattened scans show the same receipt. */
export async function scanThumb(jpeg: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await sharp(jpeg).greyscale().resize(THUMB.width, THUMB.height, { fit: "fill" }).raw().toBuffer());
}

export function thumbDistance(a: Uint8Array, b: Uint8Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return d / a.length;
}

/** Below this average difference (0..255) a scan counts as the sample. Other sample pages measure 13 and up. */
export const SCAN_MATCH_LIMIT = 8;

type ScanSample = { file: string; corners: number[][]; expected: Expected };

/** The sample scan photos, each processed with its true corners. */
export async function loadScanSamples(dir = FIXTURE_DIR) {
  const file = path.join(/* turbopackIgnore: true */ dir, "scan-corners.json");
  const list = JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8")) as Record<string, Omit<ScanSample, "file">>;
  const out: { file: string; thumb: Uint8Array; data: Extraction; quad: Quad }[] = [];
  for (const [name, s] of Object.entries(list)) {
    const bytes = readFileSync(/* turbopackIgnore: true */ path.join(dir, name));
    const meta = await sharp(bytes).metadata();
    const quad = s.corners.map(([x, y]) => ({ x: x / meta.width!, y: y / meta.height! })) as Quad;
    const scan = await processScanPhoto(bytes, quad);
    out.push({ file: name, thumb: await scanThumb(scan.jpeg), data: expectedToExtraction(s.expected), quad });
  }
  return out;
}

type FixtureIndex = { bySha: Map<string, Extraction>; scans: Awaited<ReturnType<typeof loadScanSamples>> };
let cache: Promise<FixtureIndex> | null = null;

export function createFixtureOcr(dir = FIXTURE_DIR): OcrProvider {
  cache ??= Promise.all([loadFixturePages(dir), loadScanSamples(dir)]).then(([pages, scans]) => {
    const bySha = new Map<string, Extraction>();
    for (const p of pages) if (!p.expected.same_bytes_as) bySha.set(p.sha256, expectedToExtraction(p.expected));
    return { bySha, scans };
  });
  return {
    name: "fixtures",
    async extract(jpeg) {
      const { bySha, scans } = await cache!;
      const sha = createHash("sha256").update(jpeg).digest("hex");
      let data = bySha.get(sha) ?? null;
      if (!data && scans.length) {
        const thumb = await scanThumb(jpeg);
        const best = scans.map((s) => ({ s, d: thumbDistance(thumb, s.thumb) })).sort((a, b) => a.d - b.d)[0];
        if (best.d < SCAN_MATCH_LIMIT) data = best.s.data;
      }
      return { kind: "read", data: data ?? expectedToExtraction({ readable: false }), model: "fixtures", usage: { inputTokens: 0, outputTokens: 0 } };
    },
  };
}
