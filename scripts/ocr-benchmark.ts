/**
 * Compares OCR models on the INVENTED sample receipts in tests/fixtures/expenses.
 * Never point this at real receipts.
 *
 *   Credentials: `ant auth login` on your own computer, or ANTHROPIC_API_KEY set as a secret
 *   environment variable. Never paste a key in chat or in code. See docs/expenses.md.
 *   npm run ocr:benchmark                  # both models, 1 run each
 *   npm run ocr:benchmark -- --runs 3      # repeat to see how stable each model is
 *
 * Writes docs/ocr-benchmark.md (the table) and tests/fixtures/expenses/recorded/<model>.json
 * (the raw answers, so tests can replay real answers later).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { vendorKey } from "../src/lib/expenses/duplicates";
import { OCR_MODELS, costUsd, createAnthropicOcr, type OcrModel } from "../src/lib/expenses/ocr/anthropic";
import { FIXTURE_DIR, expectedToExtraction, loadFixturePages } from "../src/lib/expenses/ocr/fixtures";
import type { Extraction } from "../src/lib/expenses/ocr/schema";

const FIELDS = [
  "readable", "document_type", "vendor_name", "vendor_business_id", "date", "time", "total_amount", "vat_amount",
  "invoice_number", "transaction_number", "category", "vehicle_number",
] as const;
type Field = (typeof FIELDS)[number];

const FIELD_HE: Record<Field, string> = {
  readable: "זיהוי עמוד לא קריא",
  document_type: "סוג המסמך",
  vendor_name: "שם ספק (עברית)",
  vendor_business_id: "ח.פ ספק",
  date: "תאריך",
  time: "שעה",
  total_amount: "סכום",
  vat_amount: 'מע"מ',
  invoice_number: "מספר חשבונית",
  transaction_number: "מספר עסקה",
  category: "סיווג",
  vehicle_number: "מספר רכב",
};

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");

function same(field: Field, want: unknown, got: unknown): boolean {
  if (want === null || want === undefined) return got === null || got === undefined || got === "";
  switch (field) {
    case "vendor_name":
      return vendorKey(String(want)) === vendorKey(String(got ?? ""));
    case "vendor_business_id":
    case "invoice_number":
    case "transaction_number":
    case "vehicle_number":
      return digits(want) === digits(got);
    case "total_amount":
    case "vat_amount":
      return typeof got === "number" && Math.abs(got - Number(want)) < 0.005;
    default:
      return want === got;
  }
}

type Score = {
  correct: Record<Field, number>;
  total: Record<Field, number>;
  cost: number;
  calls: number;
  declined: number;
  ms: number;
  hebrew: string[];
};

const zeros = () => Object.fromEntries(FIELDS.map((f) => [f, 0])) as Record<Field, number>;

async function main() {
  const apiKey = process.env.ANTHROPIC_API_KEY || undefined; // undefined: the SDK uses `ant auth login`
  const runsArg = process.argv.indexOf("--runs");
  const runs = runsArg > 0 ? Math.max(1, Number(process.argv[runsArg + 1]) || 1) : 1;
  const pages = (await loadFixturePages(FIXTURE_DIR)).filter((p) => !p.expected.same_bytes_as);
  const results = {} as Record<OcrModel, Score>;

  for (const model of OCR_MODELS) {
    const ocr = createAnthropicOcr({ apiKey, model });
    const r: Score = { correct: zeros(), total: zeros(), cost: 0, calls: 0, declined: 0, ms: 0, hebrew: [] };
    results[model] = r;
    const recorded: Record<string, Extraction | null> = {};
    for (let run = 0; run < runs; run++) {
      for (const p of pages) {
        const want = expectedToExtraction(p.expected);
        const started = Date.now();
        const out = await ocr.extract(p.jpeg);
        r.ms += Date.now() - started;
        r.calls += 1;
        r.cost += costUsd(model, out.usage);
        const got = out.kind === "read" ? out.data : null;
        if (!got) r.declined += 1;
        if (run === 0) recorded[p.sha256] = got;
        const fields: readonly Field[] = want.readable ? FIELDS : ["readable"];
        for (const f of fields) {
          r.total[f] += 1;
          const ok = got ? same(f, want[f], got[f]) : f === "readable" && !want.readable;
          if (ok) r.correct[f] += 1;
          else if (f === "vendor_name" && got) {
            r.hebrew.push(`${p.file} עמוד ${p.index}: צריך "${want.vendor_name}", נקרא "${got.vendor_name ?? "—"}"`);
          }
        }
        process.stdout.write(".");
      }
    }
    const dir = path.join(FIXTURE_DIR, "recorded");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${model}.json`), JSON.stringify(recorded, null, 2) + "\n");
  }

  const pct = (c: number, t: number) => (t ? `${Math.round((100 * c) / t)}% (${c}/${t})` : "—");
  const row = (label: string, f: (s: Score) => string) => `| ${label} | ${OCR_MODELS.map((m) => f(results[m])).join(" | ")} |`;
  const lines = [
    "# השוואת OCR: Sonnet מול Haiku",
    "",
    `הורץ ב-${new Date().toISOString().slice(0, 10)} על ${pages.length} עמודים מומצאים (tests/fixtures/expenses), ${runs} סבבים.`,
    "מדגם קטן של נתונים מומצאים בלבד: מתאים להחלטה ראשונית. לפני השקה חובה לחזור על ההשוואה עם דפים אמיתיים.",
    "",
    `| שדה | ${OCR_MODELS.join(" | ")} |`,
    `|---|${OCR_MODELS.map(() => "---").join("|")}|`,
    ...FIELDS.map((f) => row(FIELD_HE[f], (s) => pct(s.correct[f], s.total[f]))),
    row("**עלות ממוצעת לעמוד**", (s) => `$${(s.cost / s.calls).toFixed(4)}`),
    row("עלות ל-150 עמודים (תקרה חודשית)", (s) => `$${((150 * s.cost) / s.calls).toFixed(2)}`),
    row("זמן ממוצע לעמוד", (s) => `${(s.ms / s.calls / 1000).toFixed(1)} שניות`),
    row("תשובות שנדחו או לא פוענחו", (s) => String(s.declined)),
    "",
    "## טעויות בעברית (שם הספק)",
    ...OCR_MODELS.flatMap((m) => [`**${m}:**`, ...(results[m].hebrew.length ? results[m].hebrew.map((h) => `- ${h}`) : ["- אין"]), ""]),
  ];
  const outPath = path.join(process.cwd(), "docs", "ocr-benchmark.md");
  writeFileSync(outPath, lines.join("\n") + "\n");
  console.log(`\n${lines.join("\n")}\n\nנכתב ל-${outPath}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  console.error("No working Claude API credentials? See docs/expenses.md, section 'מפתח Anthropic'.");
  process.exit(1);
});
