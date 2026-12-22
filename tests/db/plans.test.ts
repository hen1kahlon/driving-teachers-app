import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

let t1: { client: SupabaseClient; id: string };

beforeAll(async () => {
  const e = testEmail("plan1");
  await allowEmails([e]);
  t1 = await signUp(e);
});
afterAll(async () => {
  await deleteUsers([t1.id]);
});

describe("plans", () => {
  it("new teachers start on the starter package", async () => {
    const { data } = await t1.client.from("subscriptions").select("plan_id").eq("user_id", t1.id).single();
    expect(data?.plan_id).toBe("starter");
  });
  it("a teacher can read plans but not change them", async () => {
    expect((await t1.client.from("plans").select("id")).data?.length).toBeGreaterThanOrEqual(3);
    await t1.client.from("plans").update({ edit_minutes: 99999 }).eq("id", "starter");
    const { data } = await service().from("plans").select("edit_minutes").eq("id", "starter").single();
    expect(data?.edit_minutes).toBe(30);
  });
  it("a teacher cannot move themselves to a bigger package", async () => {
    await t1.client.from("subscriptions").update({ plan_id: "school" }).eq("user_id", t1.id);
    const { data } = await service().from("subscriptions").select("plan_id").eq("user_id", t1.id).single();
    expect(data?.plan_id).toBe("starter");
  });
  it("the admin functions refuse a teacher", async () => {
    const a = await t1.client.rpc("admin_save_plan", { p_id: "x1", p_name: "x", p_price: null, p_minutes: 1, p_posts: 1, p_sort: 1, p_active: true });
    expect(a.error).not.toBeNull();
    const b = await t1.client.rpc("admin_set_plan", { p_user: t1.id, p_plan: "school" });
    expect(b.error).not.toBeNull();
  });
});
