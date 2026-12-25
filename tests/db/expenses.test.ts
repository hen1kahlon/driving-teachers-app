import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

let t1: { client: SupabaseClient; id: string };
let t2: { client: SupabaseClient; id: string };
let uploadId: string;
let pageId: string;

beforeAll(async () => {
  const e1 = testEmail("exp1"), e2 = testEmail("exp2");
  await allowEmails([e1, e2]);
  t1 = await signUp(e1);
  t2 = await signUp(e2);
  const up = await t1.client
    .from("expense_uploads")
    .insert({ teacher_id: t1.id, file_kind: "jpeg", file_sha256: "b".repeat(64), file_path: `${t1.id}/x/original.enc`, file_size: 10, page_count: 1 })
    .select("id")
    .single();
  expect(up.error).toBeNull();
  uploadId = up.data!.id;
  const pg = await t1.client
    .from("expense_pages")
    .insert({
      teacher_id: t1.id, upload_id: uploadId, page_index: 1, page_sha256: "c".repeat(64), image_path: `${t1.id}/x/p1.jpg.enc`,
      status: "accepted", month: "2026-11-01", doc_date: "2026-11-14", total_amount: "299.84", vat_amount: "45.74",
      category: "fuel", vendor_name_enc: "v1:a:b:c",
    })
    .select("id, counted")
    .single();
  expect(pg.error).toBeNull();
  pageId = pg.data!.id;
  expect(pg.data!.counted).toBe(true);
});

afterAll(async () => {
  await service().from("app_settings").update({ value: 150 }).eq("key", "ocr_monthly_cap");
  await deleteUsers([t1.id, t2.id]);
});

describe("expenses isolation", () => {
  it("another teacher sees none of the uploads or pages", async () => {
    expect((await t2.client.from("expense_uploads").select("id")).data).toEqual([]);
    expect((await t2.client.from("expense_pages").select("id")).data).toEqual([]);
  });

  it("another teacher cannot add pages to someone else's upload", async () => {
    const { error } = await t2.client.from("expense_pages").insert({
      teacher_id: t2.id, upload_id: uploadId, page_index: 2, page_sha256: "d".repeat(64), image_path: `${t2.id}/x`, month: "2026-11-01",
    });
    expect(error).not.toBeNull();
  });

  it("another teacher cannot change or delete a page", async () => {
    await t2.client.from("expense_pages").update({ status: "duplicate" }).eq("id", pageId);
    await t2.client.from("expense_pages").delete().eq("id", pageId);
    const { data } = await service().from("expense_pages").select("status").eq("id", pageId).single();
    expect(data!.status).toBe("accepted");
  });

  it("vendor names must be stored encrypted", async () => {
    const { error } = await t1.client.from("expense_pages").insert({
      teacher_id: t1.id, upload_id: uploadId, page_index: 3, page_sha256: "e".repeat(64), image_path: `${t1.id}/x`,
      month: "2026-11-01", vendor_name_enc: "דלק הדוגמה",
    });
    expect(error).not.toBeNull();
  });

  it("an accepted page needs an amount, and a possible duplicate is not counted", async () => {
    const bad = await t1.client.from("expense_pages").insert({
      teacher_id: t1.id, upload_id: uploadId, page_index: 4, page_sha256: "f".repeat(64), image_path: `${t1.id}/x`, month: "2026-11-01", status: "accepted",
    });
    expect(bad.error).not.toBeNull();
    const dup = await t1.client
      .from("expense_pages")
      .insert({
        teacher_id: t1.id, upload_id: uploadId, page_index: 5, page_sha256: "9".repeat(64), image_path: `${t1.id}/x`, month: "2026-11-01",
        status: "possible_duplicate", total_amount: "299.84", duplicate_of: pageId,
      })
      .select("counted")
      .single();
    expect(dup.data!.counted).toBe(false);
  });
});

describe("monthly OCR cap", () => {
  it("counts pages per teacher and stops at the cap", async () => {
    await service().from("app_settings").update({ value: 3 }).eq("key", "ocr_monthly_cap");
    const got: number[] = [];
    for (let i = 0; i < 4; i++) got.push((await t1.client.rpc("reserve_ocr_page")).data as number);
    expect(got).toEqual([1, 2, 3, -1]);
    // The other teacher has their own allowance.
    expect((await t2.client.rpc("reserve_ocr_page")).data).toBe(1);
    const { data } = await t1.client.from("ocr_usage").select("pages");
    expect(data).toEqual([{ pages: 3 }]);
  });

  it("a teacher cannot reset or raise their own count", async () => {
    await t1.client.from("ocr_usage").update({ pages: 0 }).eq("teacher_id", t1.id);
    await t1.client.from("ocr_usage").delete().eq("teacher_id", t1.id);
    const ins = await t1.client.from("ocr_usage").insert({ teacher_id: t1.id, month: "2027-01-01", pages: 0 });
    expect(ins.error).not.toBeNull();
    const { data } = await service().from("ocr_usage").select("pages").eq("teacher_id", t1.id);
    expect(data).toEqual([{ pages: 3 }]);
  });

  it("teachers can read the cap and the alert level", async () => {
    const { data } = await t1.client.from("app_settings").select("key, value").in("key", ["ocr_monthly_cap", "ocr_alert_at"]).order("key");
    expect(data).toEqual([
      { key: "ocr_alert_at", value: 100 },
      { key: "ocr_monthly_cap", value: 3 },
    ]);
  });

  it("the admin summary is closed to teachers", async () => {
    const { error } = await t1.client.rpc("admin_expense_stats");
    expect(error).not.toBeNull();
  });

  it("the storage bucket is private", async () => {
    const { data } = await service().storage.getBucket("expense-files");
    expect(data?.public).toBe(false);
    const { data: list } = await t1.client.storage.from("expense-files").list(t1.id);
    expect(list ?? []).toEqual([]);
  });

  it("a camera scan keeps the month it was taken for, and only as a first of month", async () => {
    const base = { teacher_id: t1.id, file_kind: "camera", file_path: `${t1.id}/y/original.enc`, file_size: 10, page_count: 1, channel: "camera" };
    const bad = await t1.client.from("expense_uploads").insert({ ...base, file_sha256: "e".repeat(64), target_month: "2026-10-15" });
    expect(bad.error).not.toBeNull();
    const ok = await t1.client
      .from("expense_uploads")
      .insert({ ...base, file_sha256: "f".repeat(64), target_month: "2026-10-01" })
      .select("target_month, channel")
      .single();
    expect(ok.error).toBeNull();
    expect(ok.data).toEqual({ target_month: "2026-10-01", channel: "camera" });
  });
});
