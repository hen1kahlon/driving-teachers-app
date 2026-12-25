import { runChecks, type CheckOutcome } from "./checks";
import { adiMobile } from "./formats/adi-mobile";
import { alphaDrive } from "./formats/alpha-drive";
import { extractPdfText } from "./pdf-text";
import type { IncomeFormat, ParsedReport } from "./types";

/** Every supported program. Adding one means adding a module here, nothing else. */
export const FORMATS: IncomeFormat[] = [adiMobile, alphaDrive];

export type AnalyzeResult =
  | { ok: true; report: ParsedReport; outcome: CheckOutcome }
  | { ok: false; outcome: CheckOutcome };

function rejected(code: "not_pdf" | "no_text_layer" | "unknown_format" | "ambiguous_format"): AnalyzeResult {
  return {
    ok: false,
    outcome: { status: "rejected", stops: [{ code }], warnings: [], info: [], totals: { amount: 0, lines: 0, credits: 0 } },
  };
}

/**
 * Reads an income report from its PDF text layer only. Nothing here calls an
 * outside service or AI. When no format matches exactly one program, nothing
 * is guessed.
 */
export async function analyzeIncomeReport(
  bytes: Uint8Array,
  ctx: Parameters<typeof runChecks>[1] = {},
): Promise<AnalyzeResult> {
  let doc;
  try {
    doc = await extractPdfText(bytes);
  } catch (e) {
    if (!(e instanceof Error) || e.message !== "not_pdf") throw e;
    return rejected("not_pdf");
  }
  if (!doc.pages.some((p) => p.items.length > 0)) return rejected("no_text_layer");

  const matches = FORMATS.filter((f) => f.detect(doc));
  if (matches.length === 0) return rejected("unknown_format");
  if (matches.length > 1) return rejected("ambiguous_format");

  const report = matches[0].parse(doc);
  return { ok: true, report, outcome: runChecks(report, ctx) };
}
