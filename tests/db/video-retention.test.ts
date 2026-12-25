import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { removeExpiredVideos } from "@/lib/video/retention";
import { allowEmails, anon, deleteUsers, service, signUp, testEmail } from "./helpers";

/** The clean-up of old videos against the real database and the real storage. */
const BUCKET = "teacher-videos";
const svc = service();
let a: Awaited<ReturnType<typeof signUp>>, b: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  const [ea, eb] = [testEmail("ret1"), testEmail("ret2")];
  await allowEmails([ea, eb]);
  a = await signUp(ea);
  b = await signUp(eb);
});
afterAll(async () => { await deleteUsers([a.id, b.id]); });

const past = new Date(Date.now() - 60_000).toISOString();
async function make(teacher: string, status: string, edited: boolean) {
  const id = crypto.randomUUID();
  const raw = `${teacher}/${id}/raw.mp4`, done = `${teacher}/${id}/edited.mp4`;
  for (const path of edited ? [raw, done] : [raw]) expect((await svc.storage.from(BUCKET).upload(path, new Uint8Array([1, 2, 3]), { contentType: "video/mp4" })).error).toBeNull();
  const r = await svc.from("videos").insert({ id, teacher_id: teacher, file_path: raw, edited_path: edited ? done : null, mime_type: "video/mp4", size_bytes: 3, status });
  expect(r.error).toBeNull();
  return id;
}
const files = async (teacher: string, id: string) => ((await svc.storage.from(BUCKET).list(`${teacher}/${id}`)).data ?? []).map((f) => f.name).sort();
const row = async (id: string) => (await svc.from("videos").select("status, edited_path, raw_expires_at, raw_deleted_at, edited_expires_at").eq("id", id).single()).data!;
const due = async (id: string, dates: Record<string, string>) => expect((await svc.from("videos").update(dates).eq("id", id)).error).toBeNull();

describe("old videos", () => {
  it("first the original goes, then the edited file. The row stays, and other videos are not touched", async () => {
    const id = await make(a.id, "ready", true);
    const other = await make(b.id, "ready", true);
    await removeExpiredVideos(svc, BUCKET);
    expect(await files(a.id, id)).toEqual(["edited.mp4", "raw.mp4"]);

    await due(id, { raw_expires_at: past });
    await removeExpiredVideos(svc, BUCKET);
    expect(await files(a.id, id)).toEqual(["edited.mp4"]);
    expect(await row(id)).toMatchObject({ status: "ready", raw_expires_at: null });

    await due(id, { edited_expires_at: past });
    await removeExpiredVideos(svc, BUCKET);
    expect(await files(a.id, id)).toEqual([]);
    expect(await row(id)).toMatchObject({ status: "expired", edited_path: null, edited_expires_at: null });

    expect(await files(b.id, other)).toEqual(["edited.mp4", "raw.mp4"]);
    expect((await svc.from("video_file_deletions").select("path").like("path", `${a.id}/%`)).data).toEqual([]);
  });

  it("a scheduled post keeps the edited file", async () => {
    const id = await make(a.id, "approved", true);
    const acc = await svc.from("social_accounts").insert({ teacher_id: a.id, platform: "youtube", external_id: "ret", access_token_enc: "v1:x:y:z" }).select("id").single();
    expect((await svc.from("video_posts").insert({ teacher_id: a.id, video_id: id, account_id: acc.data!.id, scheduled_at: new Date(Date.now() + 86_400_000).toISOString() })).error).toBeNull();
    await due(id, { raw_expires_at: past, edited_expires_at: past });
    await removeExpiredVideos(svc, BUCKET);
    expect(await files(a.id, id)).toEqual(["edited.mp4"]);
    expect((await row(id)).status).toBe("approved");

    // The same reads as the list, the home page and the video page.
    const seen = await a.client.from("videos").select("id, edited_path, raw_expires_at, raw_deleted_at, edited_expires_at, video_posts(status)").eq("id", id).single();
    expect(seen.error).toBeNull();
    expect(seen.data!.video_posts).toEqual([{ status: "queued" }]);

    // Cancelled after the date has passed: the teacher still gets two more weeks, not an immediate deletion.
    expect((await svc.from("video_posts").update({ status: "cancelled" }).eq("video_id", id)).error).toBeNull();
    await removeExpiredVideos(svc, BUCKET);
    expect(await files(a.id, id)).toEqual(["edited.mp4"]);
    expect(Date.parse((await row(id)).edited_expires_at!)).toBeGreaterThan(Date.now() + 13 * 86_400_000);
  });

  it("a teacher sees their own dates, cannot move them, and cannot reach the clean-up or its list", async () => {
    const id = await make(a.id, "ready", true);
    expect((await a.client.from("videos").select("raw_expires_at").eq("id", id).single()).data!.raw_expires_at).not.toBeNull();
    expect((await b.client.from("videos").select("raw_expires_at").eq("id", id)).data).toEqual([]);
    expect((await a.client.from("videos").update({ raw_expires_at: "2099-01-01" }).eq("id", id)).error).not.toBeNull();
    for (const c of [a.client, anon()]) {
      expect((await c.rpc("expire_videos")).error).not.toBeNull();
      expect((await c.from("video_file_deletions").select("path")).error).not.toBeNull();
      expect((await c.from("video_file_deletions").insert({ path: `${b.id}/x` })).error).not.toBeNull();
    }
  });
});
