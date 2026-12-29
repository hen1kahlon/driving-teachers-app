import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allowEmails, anon, deleteUsers, service, signUp, testEmail } from "./helpers";

/**
 * Cross-teacher isolation for every table that holds a teacher's data and every private bucket.
 * Teacher A gets one row in each place; teacher B and a signed-out visitor must see, change and delete nothing.
 */
let a: { client: SupabaseClient; id: string };
let b: { client: SupabaseClient; id: string };
const rows: { table: string; id: string | number; idCol: string }[] = [];
const BUCKETS = ["income-reports", "expense-files", "accountant-packages", "teacher-videos"];

beforeAll(async () => {
  const [ea, eb] = [testEmail("xa"), testEmail("xb")];
  await allowEmails([ea, eb]);
  a = await signUp(ea);
  b = await signUp(eb);
  const svc = service();
  const ins = async (table: string, row: Record<string, unknown>, idCol = "id") => {
    const { data, error } = await svc.from(table).insert(row).select(idCol).single();
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push({ table, id: (data as unknown as Record<string, string | number>)[idCol], idCol });
    return (data as unknown as Record<string, string>)[idCol];
  };
  const T = a.id;
  const month = "2026-12-01";
  const upload = await ins("expense_uploads", { teacher_id: T, file_kind: "pdf", file_sha256: "a".repeat(64), file_path: `${T}/x`, file_size: 1 });
  await ins("expense_pages", { teacher_id: T, upload_id: upload, page_index: 1, page_sha256: "b".repeat(64), image_path: `${T}/p`, month });
  const report = await ins("income_reports", { teacher_id: T, source: "adi_mobile", status: "accepted", file_sha256: "c".repeat(64), file_size: 1 });
  await ins("income_lines", { report_id: report, teacher_id: T, source: "adi_mobile", position: 1, doc_number: "1", doc_date: month, customer_name_enc: "v1:x:y:z", amount: 1 });
  await ins("accountant_packages", { teacher_id: T, period_start: month, period_end: "2027-01-01", file_path: `${T}/z`, file_size: 1 });
  const video = await ins("videos", { teacher_id: T, file_path: `${T}/v.mp4`, mime_type: "video/mp4", size_bytes: 10 });
  const acct = await ins("social_accounts", { teacher_id: T, platform: "youtube", external_id: "x", access_token_enc: "v1:x:y:z" });
  await ins("video_posts", { teacher_id: T, video_id: video, account_id: acct, scheduled_at: new Date(Date.now() + 3600_000).toISOString() });
  await ins("support_grants", { teacher_id: T, code_hash: `h${Date.now()}`, scopes: ["expenses"] });
  await ins("ocr_usage", { teacher_id: T, month, pages: 3 }, "teacher_id");
  await ins("lead_pages", { teacher_id: T, enabled: true }, "teacher_id");
  await ins("leads", { teacher_id: T, first_name: "דנה", phone: "0501234567", license: "A2" });
  await ins("tax_filings", { teacher_id: T, kind: "vat", period_start: "2027-01-01", period_end: "2027-02-28" });
  await ins("terms_acceptances", { teacher_id: T, version: "1.1.2027", text_hash: "d".repeat(64), signed_name: "מורה מומצא" });
  for (const bucket of BUCKETS) await svc.storage.from(bucket).upload(`${T}/probe.bin`, new Uint8Array([1, 2, 3]), { upsert: true, contentType: bucket === "teacher-videos" ? "video/mp4" : "application/octet-stream" });
});

afterAll(async () => {
  const svc = service();
  for (const bucket of BUCKETS) await svc.storage.from(bucket).remove([`${a.id}/probe.bin`]);
  await deleteUsers([a.id, b.id]);
});

const OWNED = ["expense_uploads", "expense_pages", "income_reports", "income_lines", "accountant_packages", "videos", "video_posts", "social_accounts", "support_grants", "ocr_usage", "lead_pages", "leads", "tax_filings", "terms_acceptances"];

describe("positive control: teacher A does see their own data (otherwise 'blocked for everyone' would also pass)", () => {
  for (const table of OWNED) {
    it(`${table}: A reads their own row`, async () => {
      const mine = rows.find((r) => r.table === table)!;
      const { data, error } = await a.client.from(table).select(mine.idCol).eq(mine.idCol, mine.id);
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
    });
  }
});

describe("tokens stay server-side even for their owner", () => {
  it("A cannot read their own social tokens from the browser", async () => {
    const r = await a.client.from("social_accounts").select("access_token_enc, refresh_token_enc");
    expect(r.error).not.toBeNull();
  });
});

describe("another teacher and a signed-out visitor see nothing of teacher A", () => {
  for (const table of OWNED) {
    it(`${table}: cannot read`, async () => {
      expect((await b.client.from(table).select("*")).data ?? []).toHaveLength(0);
      expect((await anon().from(table).select("*")).data ?? []).toHaveLength(0);
    });
    it(`${table}: cannot change or delete`, async () => {
      const mine = rows.find((r) => r.table === table)!;
      const before = (await service().from(table).select("*").eq(mine.idCol, mine.id).single()).data;
      for (const c of [b.client, anon()]) {
        await c.from(table).delete().eq(mine.idCol, mine.id);
        await c.from(table).update({ created_at: "2000-01-01T00:00:00Z" }).eq(mine.idCol, mine.id);
      }
      const after = (await service().from(table).select("*").eq(mine.idCol, mine.id).maybeSingle()).data;
      expect(after).toEqual(before);
    });
  }
  it("cannot attach their own video post to A's video or account", async () => {
    const video = rows.find((r) => r.table === "videos")!.id;
    const acct = rows.find((r) => r.table === "social_accounts")!.id;
    const r = await b.client.from("video_posts").insert({ teacher_id: b.id, video_id: video, account_id: acct, scheduled_at: new Date(Date.now() + 3600_000).toISOString() });
    const { data } = await service().from("video_posts").select("id").eq("teacher_id", b.id);
    expect(r.error !== null || (data ?? []).length === 0).toBe(true);
  });
  it("cannot write rows in A's name", async () => {
    for (const [table, row] of [
      ["lead_pages", { teacher_id: a.id }],
      ["ocr_usage", { teacher_id: a.id, month: "2026-11-01", pages: 1 }],
      ["tax_filings", { teacher_id: a.id, kind: "vat", period_start: "2027-03-01", period_end: "2027-03-31" }],
      ["terms_acceptances", { teacher_id: a.id, version: "2.1.2027", text_hash: "d".repeat(64), signed_name: "מורה מומצא" }],
      ["videos", { teacher_id: a.id, file_path: `${a.id}/x`, mime_type: "video/mp4", size_bytes: 1 }],
    ] as const) {
      const r = await b.client.from(table).insert(row);
      expect(r.error, table).not.toBeNull();
    }
  });
});

describe("a row cannot point at another teacher's file", () => {
  // The server opens and deletes files by the path in the row, with the secret key.
  const bad = () => [`${a.id}/secret`, `${b.id}/../${a.id}/secret`, "x"];
  const sha = (n: number) => String(n).repeat(64);
  it("new rows: own folder only", async () => {
    for (const [i, path] of bad().entries()) {
      const tries: Record<string, Record<string, unknown>> = {
        videos: { teacher_id: b.id, file_path: path, mime_type: "video/mp4", size_bytes: 1, status: "uploading" },
        expense_uploads: { teacher_id: b.id, file_kind: "pdf", file_sha256: sha(i), file_path: path, file_size: 1 },
        income_reports: { teacher_id: b.id, status: "accepted", file_sha256: sha(i), file_path: path, file_size: 1 },
      };
      for (const [table, row] of Object.entries(tries)) expect((await b.client.from(table).insert(row)).error?.code, `${table} ${path}`).toBe("23514");
    }
  });
  it("existing rows cannot be moved to another teacher's file", async () => {
    const up = await b.client.from("expense_uploads").insert({ teacher_id: b.id, file_kind: "pdf", file_sha256: sha(7), file_path: `${b.id}/u`, file_size: 1 }).select("id").single();
    expect(up.error).toBeNull();
    const page = await b.client.from("expense_pages").insert({ teacher_id: b.id, upload_id: up.data!.id, page_index: 1, page_sha256: sha(8), image_path: `${b.id}/p`, month: "2026-11-01" }).select("id").single();
    expect(page.error).toBeNull();
    const report = await b.client.from("income_reports").insert({ teacher_id: b.id, status: "accepted", file_sha256: sha(9), file_path: `${b.id}/r`, file_size: 1 }).select("id").single();
    expect(report.error).toBeNull();
    for (const path of bad()) {
      expect((await b.client.from("expense_pages").update({ image_path: path }).eq("id", page.data!.id)).error?.code).toBe("23514");
      expect((await b.client.from("income_reports").update({ file_path: path }).eq("id", report.data!.id)).error?.code).toBe("23514");
    }
    await b.client.from("expense_uploads").delete().eq("id", up.data!.id);
    await b.client.from("income_reports").delete().eq("id", report.data!.id);
  });
});

describe("marks of filed reports", () => {
  const mark = (row: Record<string, unknown>) => b.client.from("tax_filings").insert({ teacher_id: b.id, kind: "vat", ...row });
  it("a teacher marks once, and can take it back", async () => {
    const row = { period_start: "2027-01-01", period_end: "2027-01-31" };
    expect((await mark(row)).error).toBeNull();
    expect((await mark(row)).error?.code).toBe("23505");
    await b.client.from("tax_filings").delete().eq("teacher_id", b.id);
    expect((await b.client.from("tax_filings").select("id")).data).toEqual([]);
  });
  it("only whole periods of one or two months", async () => {
    for (const [period_start, period_end] of [["2027-01-02", "2027-01-31"], ["2027-01-01", "2027-03-31"], ["2027-01-01", "2027-01-30"], ["2027-02-01", "2027-01-31"]])
      expect((await mark({ period_start, period_end })).error?.code, period_end).toBe("23514");
  });
});

describe("a signature on the terms", () => {
  const row = () => ({ teacher_id: b.id, version: "1.1.2027", text_hash: "d".repeat(64), signed_name: "מורה אחרת" });
  it("is signed once for a version, and the teacher cannot change it, remove it or choose its time", async () => {
    const table = () => b.client.from("terms_acceptances");
    expect((await table().insert({ ...row(), accepted_at: "2020-01-01T00:00:00Z" })).error?.code).toBe("42501");
    expect((await table().insert(row())).error).toBeNull();
    expect((await table().insert(row())).error?.code).toBe("23505");
    expect((await table().update({ signed_name: "שם אחר" }).eq("teacher_id", b.id)).error?.code).toBe("42501");
    expect((await table().delete().eq("teacher_id", b.id)).error?.code).toBe("42501");
    const { data } = await table().select("signed_name, accepted_at");
    expect(data).toHaveLength(1);
    expect(data![0].signed_name).toBe("מורה אחרת");
    expect(Math.abs(Date.now() - Date.parse(data![0].accepted_at))).toBeLessThan(600_000);
  });
});

describe("private files", () => {
  for (const bucket of BUCKETS) {
    it(`${bucket}: another teacher and visitors cannot list, download or sign A's file`, async () => {
      for (const c of [b.client, anon()]) {
        expect((await c.storage.from(bucket).list(a.id)).data ?? []).toHaveLength(0);
        expect((await c.storage.from(bucket).download(`${a.id}/probe.bin`)).error).not.toBeNull();
        expect((await c.storage.from(bucket).createSignedUrl(`${a.id}/probe.bin`, 60)).error).not.toBeNull();
        expect((await c.storage.from(bucket).remove([`${a.id}/probe.bin`])).data ?? []).toHaveLength(0);
      }
      expect((await service().storage.from(bucket).download(`${a.id}/probe.bin`)).error).toBeNull();
    });
    it(`${bucket}: another teacher cannot upload into A's folder`, async () => {
      const r = await b.client.storage.from(bucket).upload(`${a.id}/evil.bin`, new Uint8Array([9]), { contentType: bucket === "teacher-videos" ? "video/mp4" : "application/octet-stream" });
      expect(r.error).not.toBeNull();
    });
  }
});

describe("keys and support access", () => {
  it("wrapped encryption keys are unreadable to everyone but the server", async () => {
    expect((await b.client.from("teacher_keys").select("*")).data ?? []).toHaveLength(0);
    expect((await a.client.from("teacher_keys").select("*")).data ?? []).toHaveLength(0);
    expect((await anon().from("teacher_keys").select("*")).data ?? []).toHaveLength(0);
  });
  it("a teacher cannot create or redeem a support grant for someone else", async () => {
    const r = await b.client.from("support_grants").insert({ teacher_id: a.id, code_hash: `x${Date.now()}`, scopes: ["expenses"] });
    expect(r.error).not.toBeNull();
  });
});
