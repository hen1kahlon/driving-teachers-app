import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import ExcelJS from "exceljs";
import { unzipSync } from "fflate";
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

/** The package for the accountant holds both the clean page and the file exactly as the teacher uploaded it. */
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [...jar].map(([name, value]) => ({ name, value })), set: (n: string, v: string) => void jar.set(n, v) }) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
process.env.SUPABASE_SECRET_KEY = SECRET;
process.env.ENCRYPTION_KEY_PROVIDER = "env";
process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");

const pdf = new Uint8Array(readFileSync("tests/fixtures/expenses/camscanner-batch-FAKE.pdf"));
const jpg = new Uint8Array(readFileSync("tests/fixtures/expenses/fuel-receipt-FAKE.jpg"));
const period = { start: "2026-11-01", end: "2026-12-31", months: ["2026-11-01", "2026-12-01"] };
let id = "";
const stored: string[] = [], packages: string[] = [];
const idOf = (path: string) => path.split("/")[1].split(".")[0];
const whole = async (path: string) => {
  const { readPackage } = await import("@/lib/accountant/service");
  const pieces: Buffer[] = [];
  for await (const p of readPackage(id, idOf(path), path)) pieces.push(p);
  return Buffer.concat(pieces);
};
const accept = async () => {
  const { data } = await service().from("expense_pages").select("id, image_path, expense_uploads(file_path)").eq("teacher_id", id);
  for (const p of data as unknown as { id: string; image_path: string; expense_uploads: { file_path: string } }[]) {
    stored.push(p.image_path, p.expense_uploads.file_path);
    const { error } = await service().from("expense_pages").update({ status: "accepted", category: "fuel", total_amount: 118, vat_amount: 18, doc_date: "2026-11-05" }).eq("id", p.id);
    expect(error).toBeNull();
  }
};

beforeAll(async () => {
  const email = testEmail("orig");
  await allowEmails([email]);
  id = (await signUp(email)).id;
  const c = createServerClient(SUPA_URL, PUBLISHABLE, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  expect((await c.auth.signInWithPassword({ email, password: "Passw0rd!x" })).error).toBeNull();
  expect((await service().from("teacher_profiles").upsert({ user_id: id, full_name: "מורה לדוגמה", phone: "0500000000", software: "adi_mobile", national_id_enc: "v1:a:b:c" })).error).toBeNull();
  const { ingestExpenseFile } = await import("@/lib/expenses/ingest");
  for (const [bytes, fileName] of [[pdf, "batch-FAKE.pdf"], [jpg, "fuel-FAKE.jpg"]] as const) {
    const r = await ingestExpenseFile({ teacherId: id, bytes, fileName, channel: "upload", targetMonth: "2026-11-01" });
    expect(r.kind).toBe("stored");
  }
  await accept();
}, 60_000);
afterAll(async () => {
  await service().storage.from("expense-files").remove([...new Set(stored)]);
  const { removePackage } = await import("@/lib/accountant/service");
  for (const p of packages) await removePackage(id, idOf(p), p);
  await deleteUsers([id]);
});

it("holds each original once and unchanged, next to the clean pages, and the sheet points to both", async () => {
  const { buildPackage } = await import("@/lib/accountant/service");
  const built = await buildPackage(id, period, randomUUID());
  packages.push(built.path);
  const files = unzipSync(await whole(built.path)), names = Object.keys(files);
  const clean = names.filter((n) => n.startsWith("מסמכי הוצאות/")), originals = names.filter((n) => n.startsWith("מסמכי הוצאות - מקור/"));
  expect(built.expenseDocs).toBeGreaterThan(2);
  expect(clean).toHaveLength(built.expenseDocs);
  expect(originals.map((n) => n.split(".").at(-1)).sort()).toEqual(["jpg", "pdf"]);
  expect(Buffer.from(files[originals.find((n) => n.endsWith(".pdf"))!]).equals(Buffer.from(pdf))).toBe(true);
  expect(Buffer.from(files[originals.find((n) => n.endsWith(".jpg"))!]).equals(Buffer.from(jpg))).toBe(true);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(files[names.find((n) => n.endsWith(".xlsx"))!] as unknown as ArrayBuffer);
  const sheet = wb.getWorksheet("הוצאות")!;
  for (let r = 2; r <= sheet.rowCount; r++) for (const col of [9, 10]) expect(names).toContain(sheet.getRow(r).getCell(col).value);
});

it("leaves nothing out of a package that is larger than one stored file can be", async () => {
  const { ingestExpenseFile } = await import("@/lib/expenses/ingest");
  const { buildPackage, readPackage } = await import("@/lib/accountant/service");
  const noise = await sharp(randomBytes(1300 * 1000 * 3), { raw: { width: 1300, height: 1000, channels: 3 } }).jpeg({ quality: 97 }).toBuffer();
  const photos = Array.from({ length: 15 }, () => Buffer.concat([noise, randomBytes(Math.max(16, 3_900_000 - noise.length))]));
  for (const [i, bytes] of photos.entries())
    expect((await ingestExpenseFile({ teacherId: id, bytes, fileName: `big-${i}-FAKE.jpg`, channel: "upload", targetMonth: "2026-11-01" })).kind).toBe("stored");
  await accept();
  const built = await buildPackage(id, period, randomUUID());
  packages.push(built.path);
  expect(built.size).toBeGreaterThan(52_428_800);
  const zip = await whole(built.path);
  expect(zip.length).toBe(built.size);
  const files = unzipSync(zip);
  const inside = new Set(Object.entries(files).filter(([n]) => n.startsWith("מסמכי הוצאות - מקור/")).map(([, b]) => Buffer.from(b).toString("base64").slice(-40)));
  expect(inside.size).toBe(17);
  for (const p of photos) expect(inside.has(p.toString("base64").slice(-40))).toBe(true);

  // The download joins the pieces into the same file, with the size the browser was told.
  const packageId = idOf(built.path);
  const row = await service().from("accountant_packages").insert({ id: packageId, teacher_id: id, period_start: period.start, period_end: period.end, file_path: built.path, file_size: built.size });
  expect(row.error).toBeNull();
  const { GET } = await import("@/app/accountant/[id]/download/route");
  const get = () => GET(new Request("http://localhost/x") as never, { params: Promise.resolve({ id: packageId }) });
  const answer = await get();
  expect(answer.headers.get("content-length")).toBe(String(built.size));
  expect(Buffer.from(await answer.arrayBuffer()).equals(zip)).toBe(true);

  // A package that lost a piece fails, and never looks complete.
  await service().storage.from("accountant-packages").remove([`${id}/${idOf(built.path)}.zip.1`]);
  await expect(async () => { for await (const p of readPackage(id, idOf(built.path), built.path)) void p; }).rejects.toThrow("storage_failed");
  await expect((await get()).arrayBuffer()).rejects.toThrow();
}, 90_000);
