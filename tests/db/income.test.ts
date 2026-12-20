import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

let t1: { client: SupabaseClient; id: string };
let t2: { client: SupabaseClient; id: string };
let reportId: string;

beforeAll(async () => {
  const e1 = testEmail("inc1"), e2 = testEmail("inc2");
  await allowEmails([e1, e2]);
  t1 = await signUp(e1);
  t2 = await signUp(e2);
  const { data, error } = await t1.client
    .from("income_reports")
    .insert({ teacher_id: t1.id, source: "adi_mobile", status: "accepted", file_sha256: "a".repeat(64), file_size: 10 })
    .select("id")
    .single();
  expect(error).toBeNull();
  reportId = data!.id;
  const line = await t1.client.from("income_lines").insert({
    report_id: reportId, teacher_id: t1.id, source: "adi_mobile", position: 1, doc_number: "362",
    doc_date: "2026-12-01", customer_name_enc: "v1:a:b:c", amount: "380.00",
  });
  expect(line.error).toBeNull();
  await service().storage.from("income-reports").upload(`${t1.id}/${reportId}.pdf.enc`, new Blob(["DTA1secret"]));
});

afterAll(async () => {
  await service().storage.from("income-reports").remove([`${t1.id}/${reportId}.pdf.enc`]);
  await deleteUsers([t1.id, t2.id]);
});

describe("income reports isolation", () => {
  it("another teacher sees none of the reports or lines", async () => {
    expect((await t2.client.from("income_reports").select("id")).data).toEqual([]);
    expect((await t2.client.from("income_lines").select("id")).data).toEqual([]);
  });

  it("another teacher cannot add lines to someone else's report", async () => {
    const { error } = await t2.client.from("income_lines").insert({
      report_id: reportId, teacher_id: t2.id, source: "adi_mobile", position: 2, doc_number: "1",
      doc_date: "2026-12-01", customer_name_enc: "v1:a:b:c", amount: "1.00",
    });
    expect(error).not.toBeNull();
  });

  it("another teacher cannot change or delete the report", async () => {
    await t2.client.from("income_lines").update({ counted: false }).eq("report_id", reportId);
    await t2.client.from("income_reports").delete().eq("id", reportId);
    const { data } = await service().from("income_lines").select("counted").eq("report_id", reportId).single();
    expect(data!.counted).toBe(true);
  });

  it("customer names must be stored encrypted", async () => {
    const { error } = await t1.client.from("income_lines").insert({
      report_id: reportId, teacher_id: t1.id, source: "adi_mobile", position: 3, doc_number: "9",
      doc_date: "2026-12-01", customer_name_enc: "דנה מומצאת", amount: "1.00",
    });
    expect(error).not.toBeNull();
  });

  it("nobody but the server can read the stored original files, not even their owner directly", async () => {
    const own = await t1.client.storage.from("income-reports").download(`${t1.id}/${reportId}.pdf.enc`);
    const other = await t2.client.storage.from("income-reports").download(`${t1.id}/${reportId}.pdf.enc`);
    expect(own.data).toBeNull();
    expect(other.data).toBeNull();
  });

  it("the same file cannot be stored twice for a teacher", async () => {
    const { error } = await t1.client
      .from("income_reports")
      .insert({ teacher_id: t1.id, source: "adi_mobile", status: "accepted", file_sha256: "a".repeat(64), file_size: 10 });
    expect(error).not.toBeNull();
  });

  it("income reports by email start turned off", async () => {
    const { data } = await service().rpc("real_teachers_open");
    expect(data).toBe(false);
    const cols = await service().from("teacher_profiles").select("income_email_enabled").limit(1);
    expect(cols.error).toBeNull();
  });

  it("a teacher cannot call the admin income statistics", async () => {
    const { error } = await t1.client.rpc("admin_income_stats");
    expect(error).not.toBeNull();
  });
});
