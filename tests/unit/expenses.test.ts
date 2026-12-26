import { readFileSync } from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import { evaluatePage, flagsAfterEdit, sureDocumentType, vatFits } from "@/lib/expenses/checks";
import { isPossibleDuplicate, type DupFields } from "@/lib/expenses/duplicates";
import { createAnthropicOcr, costUsd, pickOcrModel } from "@/lib/expenses/ocr/anthropic";
import { createFixtureOcr, expectedToExtraction, loadFixturePages } from "@/lib/expenses/ocr/fixtures";
import type { Extraction } from "@/lib/expenses/ocr/schema";
import { detectKind, splitUpload, targetSize } from "@/lib/expenses/split";

const DIR = path.join(process.cwd(), "tests", "fixtures", "expenses");
const file = (n: string) => new Uint8Array(readFileSync(path.join(DIR, n)));
const TEACHER_ID = "000000018"; // invented
const now = new Date("2026-12-20T10:00:00Z");
const uploadedAt = new Date("2026-12-20T09:00:00Z");

let pages: Awaited<ReturnType<typeof loadFixturePages>>;
beforeAll(async () => {
  pages = await loadFixturePages(DIR);
}, 60_000);

const page = (f: string, i: number) => pages.find((p) => p.file === f && p.index === i)!;
const dupFields = (e: Extraction): DupFields => ({
  date: e.date, time: e.time, totalAgorot: e.total_amount === null ? null : Math.round(e.total_amount * 100),
  vendorName: e.vendor_name, vendorBusinessId: e.vendor_business_id, invoiceNumber: e.invoice_number, transactionNumber: e.transaction_number,
});

describe("what kind of document it is", () => {
  it("leaves a receipt that shows VAT to the teacher, because its title may have been misread", () => {
    expect(sureDocumentType({ document_type: "receipt", vat_amount: 39.92 })).toBeNull();
    expect(sureDocumentType({ document_type: "receipt", vat_amount: 0 })).toBe("receipt");
    expect(sureDocumentType({ document_type: "receipt", vat_amount: null })).toBe("receipt");
    expect(sureDocumentType({ document_type: "tax_invoice_receipt", vat_amount: 39.92 })).toBe("tax_invoice_receipt");
    expect(sureDocumentType(null)).toBeNull();
  });
});

describe("splitting uploads into pages", () => {
  it("recognizes file types by their bytes, not their names", () => {
    expect(detectKind(file("camscanner-batch-FAKE.pdf"))).toBe("pdf");
    expect(detectKind(file("fuel-receipt-FAKE.jpg"))).toBe("jpeg");
    expect(detectKind(file("supplier-invoice-screenshot-FAKE.png"))).toBe("png");
    expect(detectKind(file("receipts-FAKE.zip"))).toBe("zip");
    const heic = new Uint8Array(32);
    heic.set(Buffer.from("\0\0\0\x18ftypheic", "latin1"));
    expect(detectKind(heic)).toBe("heic");
  });

  it("splits the scanned PDF (no text layer) into 4 pages and the ZIP into 3", async () => {
    const pdf = await splitUpload(file("camscanner-batch-FAKE.pdf"), "x.pdf");
    expect(pdf.ok && pdf.pages.length).toBe(4);
    const zip = await splitUpload(file("receipts-FAKE.zip"), "x.zip");
    expect(zip.ok && zip.pages.map((p) => p.label)).toEqual(["car-wash-FAKE.jpg", "fuel-december-FAKE.jpg", "fuel-receipt-FAKE.jpg"]);
  });

  it("gives the same fingerprint to the same photo inside a ZIP, so it is not read twice", () => {
    expect(page("receipts-FAKE.zip", 3).sha256).toBe(page("fuel-receipt-FAKE.jpg", 1).sha256);
    expect(page("fuel-receipt-again-FAKE.jpg", 1).sha256).not.toBe(page("fuel-receipt-FAKE.jpg", 1).sha256);
  });

  it("keeps every page under the OCR size budget", () => {
    const s = targetSize(3024, 4032); // a 12MP phone photo
    expect(Math.ceil(s.width / 28) * Math.ceil(s.height / 28)).toBeLessThanOrEqual(2400);
    expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(2000);
  });

  it("refuses files it cannot handle, with a clear code", async () => {
    expect(await splitUpload(new Uint8Array(Buffer.from("just some text, not a receipt")), "a.txt")).toEqual({ ok: false, code: "unsupported" });
    expect(await splitUpload(new Uint8Array(0), "a")).toEqual({ ok: false, code: "empty" });
    const heic = new Uint8Array(64);
    heic.set(Buffer.from("\0\0\0\x18ftypheic", "latin1"));
    expect(await splitUpload(heic, "IMG_0001.HEIC")).toEqual({ ok: false, code: "heic" });
    const many: Record<string, Uint8Array> = {};
    for (let i = 0; i < 41; i++) many[`r${i}.jpg`] = new Uint8Array([1, 2, 3]);
    expect(await splitUpload(zipSync(many), "many.zip")).toEqual({ ok: false, code: "zip_too_big" });
  });

  it("skips files inside a ZIP it cannot read, and reports how many", async () => {
    const z = zipSync({ "a.txt": new Uint8Array(Buffer.from("hello")), "fuel.jpg": file("fuel-receipt-FAKE.jpg") });
    const r = await splitUpload(z, "mixed.zip");
    expect(r.ok && r.pages.length).toBe(1);
    expect(r.ok && r.skipped).toBe(1);
  });
});

describe("self-checks on what OCR read", () => {
  const ev = (f: string, i: number, teacherNationalId = TEACHER_ID) =>
    evaluatePage(expectedToExtraction(page(f, i).expected), { uploadedAt, now, teacherNationalId });

  it("accepts the fuel receipt: VAT fits 18%, month by document date", () => {
    const v = ev("fuel-receipt-FAKE.jpg", 1);
    expect(v).toMatchObject({ status: "accepted", month: "2026-11-01", docDate: "2026-11-14", totalAgorot: 29984, vatAgorot: 4574 });
    expect(v.flags).toEqual([]);
  });

  it("accepts the supplier tax invoice addressed to the teacher's business number", () => {
    const v = ev("camscanner-batch-FAKE.pdf", 1);
    expect(v).toMatchObject({ status: "accepted", month: "2026-11-01", totalAgorot: 70800, vatAgorot: 10800 });
    expect(v.flags).toEqual([]);
  });

  it("notes when the invoice is addressed to another business number (soft, still counted)", () => {
    const v = ev("camscanner-batch-FAKE.pdf", 1, "000000026");
    expect(v.status).toBe("accepted");
    expect(v.flags).toContain("other_customer");
  });

  it("insurance with no VAT is fine (exempt)", () => {
    const v = ev("camscanner-batch-FAKE.pdf", 2);
    expect(v).toMatchObject({ status: "accepted", vatAgorot: 0 });
    expect(v.flags).toEqual([]);
  });

  it("puts December receipts in December", () => {
    expect(ev("camscanner-batch-FAKE.pdf", 3).month).toBe("2026-12-01");
    expect(ev("receipts-FAKE.zip", 1).month).toBe("2026-12-01");
    expect(ev("receipts-FAKE.zip", 2).month).toBe("2026-12-01");
  });

  it("sends the smudged page to the teacher, assigned to the upload month", () => {
    const v = ev("camscanner-batch-FAKE.pdf", 4);
    expect(v.status).toBe("unreadable");
    expect(v.flags).toContain("not_readable");
    expect(v.month).toBe("2026-12-01");
  });

  it("treats a refused or unparsable OCR answer as unreadable", () => {
    expect(evaluatePage(null, { uploadedAt, now }).status).toBe("unreadable");
  });

  it("flags VAT that does not fit 18%, a future date, and a fuel receipt without a vehicle", () => {
    const base = expectedToExtraction(page("fuel-receipt-FAKE.jpg", 1).expected);
    const v = evaluatePage({ ...base, vat_amount: 20, vehicle_number: null, date: "2027-03-01" }, { uploadedAt, now });
    expect(v.flags).toEqual(expect.arrayContaining(["vat_mismatch", "fuel_no_vehicle", "date_in_future"]));
    expect(v.month).toBe("2026-12-01");
    expect(v.status).toBe("accepted");
  });

  it("allows rounding in VAT", () => {
    expect(vatFits(29984, 4574)).toBe(true);
    expect(vatFits(29984, 4500)).toBe(true); // within 1 shekel
    expect(vatFits(29984, 2000)).toBe(false);
    // Typed by hand: a slip in the VAT is noted, and a note the teacher settled goes away.
    expect(flagsAfterEdit(["declined"], { totalAgorot: 118050, vatAgorot: 50000, vehicle: false })).toEqual(["vat_mismatch", "edited"]);
    expect(flagsAfterEdit(["vat_mismatch", "vat_missing", "fuel_no_vehicle", "edited"], { totalAgorot: 11800, vatAgorot: 1800, vehicle: true })).toEqual(["edited"]);
    expect(flagsAfterEdit(["possible_duplicate"], { totalAgorot: 11800, vatAgorot: null, vehicle: false })).toEqual(["possible_duplicate", "edited"]);
  });
});

describe("possible duplicates", () => {
  const ex = (f: string, i: number) => dupFields(expectedToExtraction(page(f, i).expected));

  it("duplicate 1: the same fuel receipt photographed twice", () => {
    expect(isPossibleDuplicate(ex("fuel-receipt-again-FAKE.jpg", 1), ex("fuel-receipt-FAKE.jpg", 1))).toBe(true);
  });

  it("duplicate 2: the supplier invoice in the PDF and again as a screenshot", () => {
    expect(isPossibleDuplicate(ex("supplier-invoice-screenshot-FAKE.png", 1), ex("camscanner-batch-FAKE.pdf", 1))).toBe(true);
  });

  it("different fuel receipts are not duplicates", () => {
    expect(isPossibleDuplicate(ex("receipts-FAKE.zip", 2), ex("fuel-receipt-FAKE.jpg", 1))).toBe(false);
  });

  it("same date and amount but a different transaction number is not a duplicate", () => {
    const a = ex("fuel-receipt-FAKE.jpg", 1);
    expect(isPossibleDuplicate({ ...a, transactionNumber: "771205" }, a)).toBe(false);
  });

  it("same date and amount at a different time is not a duplicate", () => {
    const a = { ...ex("camscanner-batch-FAKE.pdf", 3), invoiceNumber: null };
    expect(isPossibleDuplicate({ ...a, time: "09:00" }, a)).toBe(false);
  });
});

describe("OCR providers", () => {
  it("uses Haiku by default, Sonnet when OCR_MODEL asks for it, and ignores unknown names", () => {
    expect(pickOcrModel(undefined)).toBe("claude-haiku-5-5");
    expect(pickOcrModel("claude-sonnet-5-5")).toBe("claude-sonnet-5-5");
    expect(pickOcrModel("claude-sonet")).toBe("claude-haiku-5-5");
  });

  it("the sample answers cover every sample page", async () => {
    const ocr = createFixtureOcr(DIR);
    const out = await ocr.extract(page("camscanner-batch-FAKE.pdf", 1).jpeg);
    expect(out.kind === "read" && out.data.total_amount).toBe(708);
  });

  it("sends Claude only the page image and fixed instructions: no names, ids or file names", async () => {
    let body: Record<string, unknown> = {};
    const fakeFetch = (async (_url: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      const answer = expectedToExtraction(page("fuel-receipt-FAKE.jpg", 1).expected);
      return new Response(
        JSON.stringify({
          id: "msg_test", type: "message", role: "assistant", model: "claude-haiku-5-5",
          content: [{ type: "text", text: JSON.stringify(answer) }],
          stop_reason: "end_turn", stop_sequence: null,
          usage: { input_tokens: 2100, output_tokens: 300 },
        }),
        { status: 200, headers: { "content-type": "application/json", "request-id": "req_test" } },
      );
    }) as typeof fetch;
    const ocr = createAnthropicOcr({ apiKey: "test-key-not-real", fetch: fakeFetch });
    const out = await ocr.extract(page("fuel-receipt-FAKE.jpg", 1).jpeg);
    expect(out.kind).toBe("read");
    expect(body.model).toBe("claude-haiku-5-5");
    const messages = body.messages as { content: { type: string; text?: string }[] }[];
    expect(messages).toHaveLength(1);
    expect(messages[0].content.map((c) => c.type)).toEqual(["image", "text"]);
    expect(messages[0].content[1].text).toBe("Read this page.");
    const sent = JSON.stringify({ ...body, messages: undefined });
    expect(sent).not.toMatch(/0000000(18|26)|FAKE|\.jpg/);
    expect(costUsd("claude-sonnet-5-5", { inputTokens: 2100, outputTokens: 300 })).toBeCloseTo(0.0072, 4);
    expect(costUsd("claude-haiku-5-5", { inputTokens: 2100, outputTokens: 300 })).toBeCloseTo(0.00036, 5);
  });

  it("an answer that was cut off, refused or does not fit is a page we could not read, not a failure", async () => {
    const whole = JSON.stringify(expectedToExtraction(page("fuel-receipt-FAKE.jpg", 1).expected));
    const answers = [
      { text: whole.slice(0, 60), stop_reason: "max_tokens" },
      { text: whole.slice(0, 60), stop_reason: "end_turn" },
      { text: whole, stop_reason: "refusal" },
      { text: '{"something":"else"}', stop_reason: "end_turn" },
      { text: null, stop_reason: "max_tokens" },
    ];
    for (const { text, stop_reason } of answers) {
      const fakeFetch = (async () => Response.json({
        id: "msg_test", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason, stop_sequence: null,
        content: text === null ? [] : [{ type: "text", text }], usage: { input_tokens: 2100, output_tokens: 4000 },
      })) as typeof fetch;
      const out = await createAnthropicOcr({ apiKey: "test-key-not-real", fetch: fakeFetch }).extract(page("fuel-receipt-FAKE.jpg", 1).jpeg);
      expect(out, stop_reason).toEqual({ kind: "declined", model: "claude-haiku-5-5", usage: { inputTokens: 2100, outputTokens: 4000 } });
    }
  });

  it("a service that is down is still a failure, so the page waits and is tried again", async () => {
    const fakeFetch = (async () => Response.json({ type: "error", error: { type: "invalid_request_error", message: "x" } }, { status: 400 })) as typeof fetch;
    await expect(createAnthropicOcr({ apiKey: "test-key-not-real", fetch: fakeFetch }).extract(page("fuel-receipt-FAKE.jpg", 1).jpeg)).rejects.toThrow();
  });
});
