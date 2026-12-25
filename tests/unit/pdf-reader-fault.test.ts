import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it, vi } from "vitest";

/** The PDF reader itself is broken on the server: that is our fault, not a bad file. */
vi.mock("@/lib/pdf", () => ({ loadPdfJs: async () => { throw new Error("Cannot find module"); } }));
const fixture = (name: string) => new Uint8Array(readFileSync(path.resolve(import.meta.dirname, "../fixtures", name)));

it("a missing reader is an error, and the teacher is not told that the file is bad", async () => {
  const { analyzeIncomeReport } = await import("@/lib/income/registry");
  const { splitUpload } = await import("@/lib/expenses/split");
  await expect(analyzeIncomeReport(fixture("adimobile-income-sample-FAKE.pdf"))).rejects.toThrow("Cannot find module");
  await expect(splitUpload(fixture("expenses/camscanner-batch-FAKE.pdf"), "x.pdf")).rejects.toThrow("Cannot find module");
});

it("a file that is not a PDF is still refused as one", async () => {
  vi.resetModules();
  vi.doUnmock("@/lib/pdf");
  const { analyzeIncomeReport } = await import("@/lib/income/registry");
  const r = await analyzeIncomeReport(new TextEncoder().encode("not a pdf at all"));
  expect(r.outcome.stops[0].code).toBe("not_pdf");
});
