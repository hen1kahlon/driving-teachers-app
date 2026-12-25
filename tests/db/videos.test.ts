import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allowEmails, deleteUsers, signUp, testEmail } from "./helpers";

let t1: { client: SupabaseClient; id: string };
let t2: { client: SupabaseClient; id: string };
let videoId: string;

beforeAll(async () => {
  const e1 = testEmail("vid1"), e2 = testEmail("vid2");
  await allowEmails([e1, e2]);
  t1 = await signUp(e1);
  t2 = await signUp(e2);
  const v = await t1.client
    .from("videos")
    .insert({ teacher_id: t1.id, title: "x", file_path: `${t1.id}/v/raw.mp4`, mime_type: "video/mp4", size_bytes: 100, status: "uploading" })
    .select("id")
    .single();
  expect(v.error).toBeNull();
  videoId = v.data!.id;
});

afterAll(async () => {
  await deleteUsers([t1.id, t2.id]);
});

describe("videos", () => {
  it("another teacher cannot see or delete it", async () => {
    expect((await t2.client.from("videos").select("id").eq("id", videoId)).data).toEqual([]);
    await t2.client.from("videos").delete().eq("id", videoId);
    expect((await t1.client.from("videos").select("id").eq("id", videoId)).data).toHaveLength(1);
  });
  it("a teacher cannot add a video for someone else", async () => {
    const r = await t2.client.from("videos").insert({ teacher_id: t1.id, file_path: `${t1.id}/y.mp4`, mime_type: "video/mp4", size_bytes: 1 });
    expect(r.error).not.toBeNull();
  });
  it("a teacher cannot move the status or exceed the size limit", async () => {
    const up = await t1.client.from("videos").update({ status: "approved" }).eq("id", videoId);
    expect(up.error).not.toBeNull();
    const big = await t1.client.from("videos").insert({ teacher_id: t1.id, file_path: `${t1.id}/b.mp4`, mime_type: "video/mp4", size_bytes: 600000000 });
    expect(big.error).not.toBeNull();
  });
  it("a teacher cannot write the transcript or result path, but can set end-card details", async () => {
    const t = await t1.client.from("videos").update({ transcript: [] }).eq("id", videoId);
    expect(t.error).not.toBeNull();
    const e = await t1.client.from("videos").update({ edited_path: `${t1.id}/x` }).eq("id", videoId);
    expect(e.error).not.toBeNull();
    const ok = await t1.client.from("videos").update({ end_name: "חן", end_city: "אשקלון", end_phone: "0501234567" }).eq("id", videoId);
    expect(ok.error).toBeNull();
  });
  it("the teacher can rename and pick a style", async () => {
    const r = await t1.client.from("videos").update({ title: "חדש", style: "colorful" }).eq("id", videoId);
    expect(r.error).toBeNull();
  });
});
