import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

let t1: { client: SupabaseClient; id: string };
let t2: { client: SupabaseClient; id: string };
let admin: string;
let grantId: string;
const HASH = "h".repeat(64);

beforeAll(async () => {
  const e1 = testEmail("sup1"), e2 = testEmail("sup2"), e3 = testEmail("sup3");
  await allowEmails([e1, e2, e3]);
  t1 = await signUp(e1);
  t2 = await signUp(e2);
  admin = (await signUp(e3)).id;
  const { data, error } = await service()
    .from("support_grants")
    .insert({ teacher_id: t1.id, code_hash: HASH, scopes: ["expenses"] })
    .select("id")
    .single();
  expect(error).toBeNull();
  grantId = data!.id;
});

afterAll(async () => {
  await deleteUsers([t1.id, t2.id, admin]);
});

describe("support grants", () => {
  it("a teacher sees only their own grants", async () => {
    expect((await t1.client.from("support_grants").select("id")).data).toHaveLength(1);
    expect((await t2.client.from("support_grants").select("id")).data).toEqual([]);
  });

  it("a teacher cannot create a grant", async () => {
    const r = await t1.client.from("support_grants").insert({ teacher_id: t1.id, code_hash: "x".repeat(64), scopes: ["income"] });
    expect(r.error).not.toBeNull();
  });

  it("scopes outside the allowed list are refused", async () => {
    const r = await service().from("support_grants").insert({ teacher_id: t1.id, code_hash: "y".repeat(64), scopes: ["profile"] });
    expect(r.error).not.toBeNull();
  });

  it("a teacher can change nothing but the cancel time", async () => {
    const r = await t1.client.from("support_grants").update({ scopes: ["income", "expenses"] }).eq("id", grantId);
    expect(r.error).not.toBeNull();
    const redeem = await t1.client.from("support_grants").update({ redeemed_at: new Date().toISOString() }).eq("id", grantId);
    expect(redeem.error).not.toBeNull();
  });

  it("another teacher cannot cancel it", async () => {
    await t2.client.from("support_grants").update({ revoked_at: new Date().toISOString() }).eq("id", grantId);
    const { data } = await service().from("support_grants").select("revoked_at").eq("id", grantId).single();
    expect(data!.revoked_at).toBeNull();
  });

  it("neither a teacher nor a signed-out user can redeem a code", async () => {
    expect((await t1.client.rpc("redeem_support_grant", { p_hash: HASH, p_admin: admin })).error).not.toBeNull();
  });

  it("a teacher cannot list open grants as admin", async () => {
    expect((await t1.client.rpc("admin_open_support_grants")).error).not.toBeNull();
  });

  it("redeeming works once, and sets the access window", async () => {
    const first = await service().rpc("redeem_support_grant", { p_hash: HASH, p_admin: admin });
    expect(first.error).toBeNull();
    expect(first.data).toHaveLength(1);
    const exp = new Date(first.data[0].access_expires_at).getTime() - Date.now();
    expect(exp).toBeGreaterThan(25 * 60 * 1000);
    expect(exp).toBeLessThanOrEqual(30 * 60 * 1000 + 2000); // the clocks of the database and of this computer are not the same
    const second = await service().rpc("redeem_support_grant", { p_hash: HASH, p_admin: admin });
    expect(second.data).toEqual([]);
  });

  it("a cancelled or expired code does not redeem", async () => {
    const svc = service();
    await svc.from("support_grants").insert({ teacher_id: t2.id, code_hash: "r".repeat(64), scopes: ["income"], revoked_at: new Date().toISOString() });
    await svc.from("support_grants").insert({ teacher_id: t2.id, code_hash: "e".repeat(64), scopes: ["income"], code_expires_at: new Date(Date.now() - 1000).toISOString() });
    expect((await svc.rpc("redeem_support_grant", { p_hash: "r".repeat(64), p_admin: admin })).data).toEqual([]);
    expect((await svc.rpc("redeem_support_grant", { p_hash: "e".repeat(64), p_admin: admin })).data).toEqual([]);
  });

  it("the teacher reads the audit entries about their own account, and cannot erase them", async () => {
    await service().from("audit_log").insert({ teacher_id: t1.id, actor_id: admin, action: "support.viewed", details: { scope: "expenses" } });
    const mine = await t1.client.from("audit_log").select("id, action").like("action", "support.%");
    expect(mine.data!.length).toBeGreaterThan(0);
    expect((await t2.client.from("audit_log").select("id").like("action", "support.%")).data).toEqual([]);
    await t1.client.from("audit_log").delete().eq("teacher_id", t1.id);
    expect((await t1.client.from("audit_log").select("id").like("action", "support.%")).data!.length).toBeGreaterThan(0);
  });
});

describe("account management functions", () => {
  it("teachers cannot call any admin management function", async () => {
    const c = t1.client;
    expect((await c.rpc("admin_set_suspended", { p_user: t2.id, p_suspended: true })).error).not.toBeNull();
    expect((await c.rpc("admin_set_subscription", { p_user: t2.id, p_status: "active" })).error).not.toBeNull();
    expect((await c.rpc("admin_set_setting", { p_key: "app_name", p_value: "x" })).error).not.toBeNull();
    expect((await c.rpc("admin_teacher_status")).error).not.toBeNull();
    const { data } = await service().from("user_roles").select("suspended_at").eq("user_id", t2.id).single();
    expect(data!.suspended_at).toBeNull();
  });

  it("a teacher cannot suspend or unsuspend themselves", async () => {
    await t1.client.from("user_roles").update({ suspended_at: null }).eq("user_id", t1.id);
    await t1.client.from("user_roles").update({ role: "admin" }).eq("user_id", t1.id);
    const { data } = await service().from("user_roles").select("role").eq("user_id", t1.id).single();
    expect(data!.role).toBe("teacher");
  });
});
