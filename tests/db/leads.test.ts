import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { saveLeadPage } from "@/lib/leads/page-settings";
import { allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

let t1: { client: SupabaseClient; id: string };
let t2: { client: SupabaseClient; id: string };
let leadId: string;

beforeAll(async () => {
  const [e1, e2] = [testEmail("lead1"), testEmail("lead2")];
  await allowEmails([e1, e2]);
  t1 = await signUp(e1);
  t2 = await signUp(e2);
  await t1.client.from("lead_pages").insert({ teacher_id: t1.id, enabled: true, retention_days: 30 });
  const { data } = await service().from("leads").insert({ teacher_id: t1.id, first_name: "דנה", phone: "0501234567", license: "A2", source: "instagram" }).select("id, expires_at, created_at").single();
  leadId = data!.id;
});
afterAll(async () => {
  await deleteUsers([t1.id, t2.id]);
});

describe("leads", () => {
  it("expiry comes from the teacher's retention days", async () => {
    const { data } = await service().from("leads").select("created_at, expires_at").eq("id", leadId).single();
    const days = (new Date(data!.expires_at).getTime() - new Date(data!.created_at).getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(30);
  });
  it("a teacher sees only their own leads", async () => {
    expect((await t1.client.from("leads").select("id")).data?.length).toBe(1);
    expect((await t2.client.from("leads").select("id")).data?.length).toBe(0);
  });
  it("nobody can insert a lead from the browser", async () => {
    const r = await t1.client.from("leads").insert({ teacher_id: t1.id, first_name: "x", phone: "0501234567", license: "A", expires_at: new Date().toISOString() });
    expect(r.error).not.toBeNull();
  });
  it("a teacher can change the status but not the contact details", async () => {
    await t1.client.from("leads").update({ status: "contacted", phone: "0509999999" }).eq("id", leadId);
    const { data } = await service().from("leads").select("status, phone").eq("id", leadId).single();
    expect(data?.phone).toBe("0501234567");
    await t1.client.from("leads").update({ status: "contacted" }).eq("id", leadId);
    expect((await service().from("leads").select("status").eq("id", leadId).single()).data?.status).toBe("contacted");
  });
  it("another teacher cannot change or delete it", async () => {
    await t2.client.from("leads").update({ status: "closed" }).eq("id", leadId);
    await t2.client.from("leads").delete().eq("id", leadId);
    expect((await service().from("leads").select("status").eq("id", leadId).single()).data?.status).toBe("contacted");
  });
  it("the settings are saved the first time and again after that, and only on the teacher's own page", async () => {
    const page = async (id: string) => (await service().from("lead_pages").select("slug, enabled, retention_days").eq("teacher_id", id).maybeSingle()).data;
    expect(await saveLeadPage(t2.client, t2.id, { enabled: true, retentionDays: 45 })).toBe(true);
    const first = await page(t2.id);
    expect(first).toMatchObject({ enabled: true, retention_days: 45 });
    expect(await saveLeadPage(t2.client, t2.id, { enabled: false, retentionDays: 60 })).toBe(true);
    expect(await page(t2.id)).toEqual({ slug: first!.slug, enabled: false, retention_days: 60 });
    const mine = await page(t1.id);
    expect(await saveLeadPage(t2.client, t1.id, { enabled: false, retentionDays: 7 })).toBe(false);
    expect(await page(t1.id)).toEqual(mine);
  });
  it("a teacher cannot change the page link or create a page for someone else", async () => {
    const before = (await service().from("lead_pages").select("slug").eq("teacher_id", t1.id).single()).data!.slug;
    await t1.client.from("lead_pages").update({ slug: "0123456789" }).eq("teacher_id", t1.id);
    expect((await service().from("lead_pages").select("slug").eq("teacher_id", t1.id).single()).data!.slug).toBe(before);
    const r = await t2.client.from("lead_pages").insert({ teacher_id: t1.id });
    expect(r.error).not.toBeNull();
  });
  it("the purge removes only expired leads and is not callable by a teacher", async () => {
    const svc = service();
    const old = (await svc.from("leads").insert({ teacher_id: t1.id, first_name: "ישן", phone: "0501111111", license: "B" }).select("id").single()).data!.id;
    await svc.from("leads").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", old);
    expect((await t1.client.rpc("purge_expired_leads")).error).not.toBeNull();
    expect((await svc.rpc("purge_expired_leads")).error).toBeNull();
    expect((await svc.from("leads").select("id").eq("id", old)).data?.length).toBe(0);
    expect((await svc.from("leads").select("id").eq("id", leadId)).data?.length).toBe(1);
  });
  it("the database rejects a bad phone or source", async () => {
    const svc = service();
    expect((await svc.from("leads").insert({ teacher_id: t1.id, first_name: "x", phone: "12", license: "A" })).error).not.toBeNull();
    expect((await svc.from("leads").insert({ teacher_id: t1.id, first_name: "x", phone: "0501234567", license: "A", source: "Bad Source!" })).error).not.toBeNull();
  });
});
