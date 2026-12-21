import "server-only";
import { createAnthropicOcr, pickOcrModel, type OcrProvider } from "./anthropic";
import { createFixtureOcr } from "./fixtures";

export type OcrSetup = { provider: OcrProvider } | { provider: null; reason: "no_key" | "fixtures_blocked" };

/**
 * Picks how pages are read:
 * - ANTHROPIC_API_KEY set (a secret environment variable, never in code or chat): Claude, model
 *   OCR_MODEL (claude-haiku-5-5 by default; an unknown name falls back to the default).
 * - OCR_PROVIDER=fixtures: answers for the invented samples only (local tests and screenshots).
 * - neither: pages wait as "pending" until a key is configured.
 */
export function getOcrSetup(realTeachersOpen: boolean): OcrSetup {
  if (process.env.OCR_PROVIDER === "fixtures") {
    if (realTeachersOpen || process.env.VERCEL_ENV === "production") return { provider: null, reason: "fixtures_blocked" };
    return { provider: createFixtureOcr() };
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return { provider: null, reason: "no_key" };
  return { provider: createAnthropicOcr({ apiKey, model: pickOcrModel(process.env.OCR_MODEL) }) };
}
