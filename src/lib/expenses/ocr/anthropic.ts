/**
 * OCR through the Claude API. Only the page image is sent: no teacher name,
 * no id number, no file name. Kept free of app imports so the model
 * comparison script can load it directly.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { extractionSchema, OCR_INSTRUCTIONS, type Extraction } from "./schema";

/**
 * Haiku by Hen's decision (2026-12-21): on the 9 invented sample pages both models read
 * every field correctly, and Haiku costs about 0.07 cents a page against Sonnet's 1.06.
 * Switch with OCR_MODEL=claude-sonnet-5-5. See docs/ocr-benchmark.md.
 */
export const DEFAULT_OCR_MODEL = "claude-haiku-5-5";
export const OCR_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"] as const;
export type OcrModel = (typeof OCR_MODELS)[number];

/** The model to use: OCR_MODEL when it names a supported model, else the default. */
export function pickOcrModel(value: string | undefined): OcrModel {
  return (OCR_MODELS as readonly string[]).includes(value ?? "") ? (value as OcrModel) : DEFAULT_OCR_MODEL;
}

/** Dollars per million tokens (Claude API list prices, checked 2026-12-20). */
export const PRICES: Record<OcrModel, { input: number; output: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

export type OcrUsage = { inputTokens: number; outputTokens: number };

export type OcrOutcome =
  | { kind: "read"; data: Extraction; model: string; usage: OcrUsage }
  | { kind: "declined"; model: string; usage: OcrUsage };

export type OcrProvider = {
  name: string;
  extract(jpeg: Uint8Array): Promise<OcrOutcome>;
};

export function costUsd(model: string, usage: OcrUsage): number {
  const p = PRICES[model as OcrModel];
  if (!p) return NaN;
  return (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000;
}

function readAnswer(text: string): Extraction | null {
  try {
    return extractionSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

export function createAnthropicOcr(opts: {
  /** Left out: the SDK finds the key itself (ANTHROPIC_API_KEY, or `ant auth login` on a personal computer). */
  apiKey?: string;
  model?: string;
  effort?: "low" | "medium" | "high";
  /** Tests only: replaces the network call. */
  fetch?: typeof globalThis.fetch;
}): OcrProvider {
  // The address is fixed on purpose: a stray ANTHROPIC_BASE_URL in the environment must not reroute receipts.
  const client = new Anthropic({ ...(opts.apiKey ? { apiKey: opts.apiKey } : {}), baseURL: "https://api.anthropic.com", maxRetries: 2, timeout: 60_000, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
  const model = opts.model ?? DEFAULT_OCR_MODEL;
  return {
    name: model,
    async extract(jpeg) {
      const response = await client.messages.create({
        model,
        max_tokens: 4000,
        output_config: { effort: opts.effort ?? "low", format: zodOutputFormat(extractionSchema) },
        system: OCR_INSTRUCTIONS,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: Buffer.from(jpeg).toString("base64") } },
              { type: "text", text: "Read this page." },
            ],
          },
        ],
      });
      const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
      // A refusal, or an answer that was cut off, is shown to the teacher as a page we could not read.
      // `messages.parse` is not used: it throws on a cut-off answer, and the page would wait at the head of the queue
      // and be sent (and paid for) again and again.
      const text = response.content.find((b) => b.type === "text")?.text;
      const data = response.stop_reason === "end_turn" && text ? readAnswer(text) : null;
      return data ? { kind: "read", data, model, usage } : { kind: "declined", model, usage };
    },
  };
}
