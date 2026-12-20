/**
 * OCR answers for the invented sample files in tests/fixtures/expenses, so
 * tests and local screenshots run without an API key and without cost.
 * Answers are matched by the fingerprint of the page image. These answers are
 * the expected values from expected.json, NOT recordings of a real model.
 * A page that is not one of the samples comes back as unreadable.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { splitUpload } from "../split";
import type { OcrProvider } from "./anthropic";
import type { Extraction } from "./schema";

type Expected = Partial<Extraction> & { readable?: boolean; same_bytes_as?: string; entry?: string; duplicate_of?: string };

export function expectedToExtraction(e: Expected): Extraction {
  if (e.readable === false) {
    return {
      readable: false, is_expense_document: true, document_type: "other", vendor_name: null, vendor_business_id: null,
      date: null, time: null, total_amount: null, vat_amount: null, amount_before_vat: null, invoice_number: null,
      transaction_number: null, category: "other", vehicle_number: null, customer_business_ids: [],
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

let cache: Promise<Map<string, Extraction>> | null = null;

export function createFixtureOcr(dir = FIXTURE_DIR): OcrProvider {
  cache ??= loadFixturePages(dir).then((pages) => {
    const map = new Map<string, Extraction>();
    for (const p of pages) if (!p.expected.same_bytes_as) map.set(p.sha256, expectedToExtraction(p.expected));
    return map;
  });
  return {
    name: "fixtures",
    async extract(jpeg) {
      const map = await cache!;
      const sha = createHash("sha256").update(jpeg).digest("hex");
      const data = map.get(sha) ?? expectedToExtraction({ readable: false });
      return { kind: "read", data, model: "fixtures", usage: { inputTokens: 0, outputTokens: 0 } };
    },
  };
}
