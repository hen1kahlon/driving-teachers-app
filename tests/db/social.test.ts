import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

let t1: { client: SupabaseClient; id: string };
let t2: { client: SupabaseClient; id: string };
let accountId: string;

beforeAll(async () => {
  const e1 = testEmail("soc1"), e2 = testEmail("soc2");
  await allowEmails([e1, e2]);
  t1 = await signUp(e1);
  t2 = await signUp(e2);
  const a = await service().from("social_accounts").insert({ teacher_id: t1.id, platform: "youtube", external_id: "UC1", display_name: "ערוץ", access_token_enc: "v1:a:b:c" }).select("id").single();
  expect(a.error).toBeNull();
  accountId = a.data!.id;
});
afterAll(async () => {
  await deleteUsers([t1.id, t2.id]);
});

describe("social accounts", () => {
  it("the teacher sees the account but never its tokens", async () => {
    const ok = await t1.client.from("social_accounts").select("id, platform, display_name").eq("id", accountId);
    expect(ok.data).toHaveLength(1);
    const tok = await t1.client.from("social_accounts").select("access_token_enc").eq("id", accountId);
    expect(tok.error).not.toBeNull();
    const all = await t1.client.from("social_accounts").select("*");
    expect(all.error).not.toBeNull();
  });
  it("another teacher sees nothing and cannot disconnect it", async () => {
    expect((await t2.client.from("social_accounts").select("id").eq("id", accountId)).data).toEqual([]);
    await t2.client.from("social_accounts").delete().eq("id", accountId);
    expect((await t1.client.from("social_accounts").select("id").eq("id", accountId)).data).toHaveLength(1);
  });
  it("a teacher cannot create accounts or posts from the browser", async () => {
    const a = await t1.client.from("social_accounts").insert({ teacher_id: t1.id, platform: "tiktok", external_id: "x", access_token_enc: "v1:a:b:c" });
    expect(a.error).not.toBeNull();
    const p = await t1.client.from("video_posts").insert({ teacher_id: t1.id, video_id: crypto.randomUUID(), account_id: accountId, scheduled_at: new Date().toISOString() });
    expect(p.error).not.toBeNull();
  });
});
