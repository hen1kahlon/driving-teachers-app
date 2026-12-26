import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { randomUUID } from "node:crypto";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

/** The VAT report from the database to the numbers, and that no teacher reaches another one's answers. */
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [...jar].map(([name, value]) => ({ name, value })), set: (n: string, v: string) => void jar.set(n, v) }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`to ${to}`); } }));
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
process.env.SUPABASE_SECRET_KEY = SECRET;
process.env.ENCRYPTION_KEY_PROVIDER = "env";
process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");

const enc = "v1:a:b:c";
const profile = (user_id: string) => ({
  user_id, full_name: "מורה לדוגמה", phone: "0500000000", software: "adi_mobile", national_id_enc: enc, business_type: "licensed_dealer", owner_id_enc: enc,
  business_name_enc: enc, business_street_enc: enc, business_city_enc: enc, business_opened_on: "2020-01-01", vat_period_months: 1, vat_detailed: "no",
  advance_method: "rate", advance_rate: 4.5, advance_period_months: 2, books_basis: "cash", teaching_vehicles: 1, teaching_motorcycles: 0,
  has_employees: false, filing_access: "personal_area", business_confirmed_at: new Date().toISOString(),
});
const users: Awaited<ReturnType<typeof signUp>>[] = [];
let page = "", otherPage = "";
const ok = <T extends { error: unknown }>(r: T) => { expect(r.error).toBeNull(); return r; };

beforeAll(async () => {
  const emails = [testEmail("vat1"), testEmail("vat2")];
  await allowEmails(emails);
  for (const e of emails) users.push(await signUp(e));
  const c = createServerClient(SUPA_URL, PUBLISHABLE, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  ok(await c.auth.signInWithPassword({ email: emails[0], password: "Passw0rd!x" }));
  const svc = service();
  for (const u of users) {
    ok(await svc.from("teacher_profiles").upsert(profile(u.id)));
    const report = randomUUID(), upload = randomUUID();
    ok(await svc.from("income_reports").insert({ id: report, teacher_id: u.id, source: "adi_mobile", status: "accepted", file_sha256: report, file_size: 1 }));
    const line = { report_id: report, teacher_id: u.id, source: "adi_mobile", customer_name_enc: enc };
    ok(await svc.from("income_lines").insert([
      { ...line, position: 1, doc_number: "1", doc_date: "2026-10-31", amount: 1180, vat: 180, amount_before_vat: 1000 },
      { ...line, position: 2, doc_number: "2", doc_date: "2026-09-01", amount: 590, vat: 90, amount_before_vat: 500 },
      { ...line, position: 3, doc_number: "3", doc_date: "2026-11-01", amount: 118, vat: 18, amount_before_vat: 100 },
    ]));
    ok(await svc.from("expense_uploads").insert({ id: upload, teacher_id: u.id, file_kind: "jpeg", file_sha256: upload, file_path: `${u.id}/x`, file_size: 1 }));
    const p = ok(await svc.from("expense_pages").insert({ teacher_id: u.id, upload_id: upload, page_index: 1, page_sha256: upload, image_path: `${u.id}/x`, status: "accepted", document_type: "tax_invoice", category: "fuel", doc_date: "2026-10-05", month: "2026-10-01", total_amount: 354, vat_amount: 54 }).select("id").single());
    if (!page) page = p.data!.id;
    else otherPage = p.data!.id;
  }
});
afterAll(() => deleteUsers(users.map((u) => u.id)));

const load = async () => (await import("@/lib/tax/load-vat")).loadVatReport(users[0].id, "2026-10");

it("waits for the teacher's answer, and then makes the numbers of their own documents only", async () => {
  expect((await load())!.report.blockers).toEqual([{ code: "expenses", count: 1 }]);
  ok(await users[0].client.from("teacher_profiles").update({ vat_shares: { fuel: "two_thirds" } }).eq("user_id", users[0].id));
  // An answer alone is not enough: without the supplier's number and the invoice number there is nothing to deduct by.
  expect([...(await load())!.report.expenses].map((e) => e.judged)).toEqual([{ ask: "invoice_details" }]);
  const { savePageVat } = await import("@/app/vat/actions");
  const save = (id: string, f: Record<string, string>) => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ documentType: "tax_invoice", share: "", allocation: "", ...f })) form.set(k, v);
    return savePageVat(id, form);
  };
  await expect(save(page, { supplierId: "12", invoiceNumber: "7" })).rejects.toThrow(`to /expenses/page/${page}?e=invoice`);
  await expect(save(otherPage, { supplierId: "000000018", invoiceNumber: "7" })).rejects.toThrow("e=save");
  await expect(save(page, { supplierId: "000000018", invoiceNumber: "7" })).rejects.toThrow("to /vat?month=2026-10");
  await expect(save(page, {})).rejects.toThrow("to /vat?month=2026-10"); // an older open form keeps both numbers
  const row = ok(await service().from("expense_pages").select("vendor_business_id_enc, invoice_number_enc").eq("id", page).single());
  expect(row.data!.vendor_business_id_enc).toMatch(/^v1:/);
  expect(row.data!.vendor_business_id_enc).not.toContain("000000018");
  const r = (await load())!;
  expect(r.gaps).toEqual({ months: [], until: null });
  expect(r.report.blockers).toEqual([]);
  expect(r.report.figures).toEqual({ taxable: 1000, outputVat: 180, equipmentVat: 0, otherVat: 36, net: 144 });
  // The advance has two months, the VAT report one.
  expect(r.advance).toMatchObject({ blocked: false, turnover: 1500, advance: 68 });
  expect(r.filed).toBeNull();
});

it("keeps the numbers that were filed, and nobody can change them", async () => {
  const mine = users[0].client;
  ok(await mine.from("tax_filings").insert({ teacher_id: users[0].id, kind: "vat", period_start: "2026-10-01", period_end: "2026-10-31", figures: { net: 144, confirmation: "123" } }));
  await mine.from("tax_filings").update({ figures: { net: 1 } }).eq("teacher_id", users[0].id);
  expect((await load())!.filed).toEqual({ figures: { net: 144, confirmation: "123" } });
  expect((await users[1].client.from("tax_filings").select("figures")).data).toEqual([]);
});

it("another teacher cannot read or change the answers", async () => {
  const other = users[1].client;
  expect((await other.from("expense_pages").select("id, vat_share").eq("id", page)).data).toEqual([]);
  expect((await other.from("expense_pages").update({ vat_share: "none", is_equipment: true }).eq("id", page).select("id")).data).toEqual([]);
  expect((await other.from("teacher_profiles").select("vat_shares").eq("user_id", users[0].id)).data).toEqual([]);
  expect((await other.from("teacher_profiles").update({ vat_shares: {} }).eq("user_id", users[0].id).select("user_id")).data).toEqual([]);
  expect((await load())!.report.figures.otherVat).toBe(36);
});

it("the database refuses an answer that does not exist", async () => {
  const mine = users[0].client;
  for (const vat_shares of [{ fuel: "all" }, { food: "full" }, ["full"], { fuel: null }])
    expect((await mine.from("teacher_profiles").update({ vat_shares }).eq("user_id", users[0].id)).error, JSON.stringify(vat_shares)).not.toBeNull();
  expect((await mine.from("expense_pages").update({ vat_share: "half" }).eq("id", page)).error).not.toBeNull();
  expect((await mine.from("expense_pages").update({ allocation_number_enc: "123456789" }).eq("id", page)).error).not.toBeNull();
});
