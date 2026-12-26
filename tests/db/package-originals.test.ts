import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import ExcelJS from "exceljs";
import { unzipSync } from "fflate";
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
const stored: string[] = [];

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
  const { data } = await service().from("expense_pages").select("id, image_path, expense_uploads(file_path)").eq("teacher_id", id);
  for (const p of data as unknown as { id: string; image_path: string; expense_uploads: { file_path: string } }[]) {
    stored.push(p.image_path, p.expense_uploads.file_path);
    const { error } = await service().from("expense_pages").update({ status: "accepted", category: "fuel", total_amount: 118, vat_amount: 18, doc_date: "2026-11-05" }).eq("id", p.id);
    expect(error).toBeNull();
  }
});
afterAll(async () => {
  await service().storage.from("expense-files").remove([...new Set(stored)]);
  await deleteUsers([id]);
});

it("holds each original once and unchanged, next to the clean pages, and the sheet points to both", async () => {
  const { buildPackage } = await import("@/lib/accountant/service");
  const built = await buildPackage(id, period);
  const files = unzipSync(built.zip), names = Object.keys(files);
  const clean = names.filter((n) => n.startsWith("מסמכי הוצאות/")), originals = names.filter((n) => n.startsWith("מסמכי הוצאות - מקור/"));
  expect(built.expenseDocs).toBeGreaterThan(2);
  expect(clean).toHaveLength(built.expenseDocs);
  expect(originals.map((n) => n.split(".").at(-1)).sort()).toEqual(["jpg", "pdf"]);
  expect(Buffer.from(files[originals.find((n) => n.endsWith(".pdf"))!]).equals(Buffer.from(pdf))).toBe(true);
  expect(Buffer.from(files[originals.find((n) => n.endsWith(".jpg"))!]).equals(Buffer.from(jpg))).toBe(true);
  expect(built.originalsLeftOut).toBe(0);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(files[names.find((n) => n.endsWith(".xlsx"))!] as unknown as ArrayBuffer);
  const sheet = wb.getWorksheet("הוצאות")!;
  for (let r = 2; r <= sheet.rowCount; r++) for (const col of [9, 10]) expect(names).toContain(sheet.getRow(r).getCell(col).value);
});
