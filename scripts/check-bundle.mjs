/**
 * After `next build`: can the server read a PDF with only the files that will be deployed?
 *
 * The tests run next to the full node_modules, so they cannot notice a file that
 * the build left out. This copies just the packages each route was given, to an
 * empty folder, and reads an invented report there.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.dirname(import.meta.dirname);
const app = path.join(root, ".next", "server", "app");
if (!existsSync(app)) throw new Error("No build found. Run `npm run build` first.");

// The routes that open a PDF the teacher sent.
const MUST_READ_PDF = ["income/upload", "income/share", "expenses/upload"];
const modules = path.join(root, "node_modules") + path.sep;
const sample = path.join(root, "tests", "fixtures", "adimobile-income-sample-FAKE.pdf");

// Loads PDF.js the same way as src/lib/pdf.ts.
const reader = `
import { readFileSync } from "node:fs";
await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
const doc = await getDocument({ data: new Uint8Array(readFileSync(process.argv[2])), disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
const page = await doc.getPage(1);
if (!(await page.getTextContent()).items.length) throw new Error("no text was read");
if (process.argv[3] === "draw") {
  const { createCanvas } = await import("@napi-rs/canvas");
  const viewport = page.getViewport({ scale: 1 });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvasContext: canvas.getContext("2d"), canvas, viewport }).promise;
}
process.exit(0);
`;

const slashes = (p) => p.replaceAll("\\", "/");
const traces = readdirSync(app, { recursive: true })
  .filter((f) => f.endsWith(".nft.json"))
  .map((f) => {
    const file = path.join(app, f);
    const files = JSON.parse(readFileSync(file, "utf8")).files.map((x) => path.resolve(path.dirname(file), x));
    return { name: slashes(f).replace(/\/(route|page)\.js\.nft\.json$/, ""), files: files.filter((x) => x.startsWith(modules)) };
  })
  .filter((t) => MUST_READ_PDF.includes(t.name));

let failed = false;
for (const name of MUST_READ_PDF) {
  if (!traces.some((t) => t.name === name)) {
    console.error(`FAIL ${name}: not in the build`);
    failed = true;
  }
}
for (const t of traces) {
  const dir = mkdtempSync(path.join(tmpdir(), "bundle-"));
  try {
    for (const f of t.files) cpSync(f, path.join(dir, path.relative(root, f)), { recursive: true });
    writeFileSync(path.join(dir, "read.mjs"), reader);
    execFileSync(process.execPath, ["read.mjs", sample, t.name.startsWith("expenses/") ? "draw" : "text"], { cwd: dir, stdio: "pipe" });
    console.log(`ok   ${t.name}`);
  } catch (e) {
    failed = true;
    console.error(`FAIL ${t.name}: ${String(e.stderr ?? e).split("\n").find((l) => l.includes("Error")) ?? e}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
