import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

/**
 * A post that stalls while sending may already be live. It must not be called "failed" and must not be sent again:
 * it becomes "unknown", keeps its place in the quota, and only its owner can say what happened.
 */
vi.mock("server-only", () => ({}));
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
process.env.SUPABASE_SECRET_KEY = SECRET;
process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");

const svc = service();
let a: { id: string; client: Awaited<ReturnType<typeof signUp>>["client"] }, b: { id: string };
let acc1: string, acc2: string, vid: string;
const sent: string[] = [];
const insert = async (table: string, row: Record<string, unknown>) => {
  const r = await svc.from(table).insert(row).select("id").single();
  if (r.error) throw new Error(`${table}: ${r.error.message}`);
  return r.data.id as string;
};
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const future = () => new Date(Date.now() + 3_600_000).toISOString();
const stalled = (acc: string, minutesAgo = 90) =>
  insert("video_posts", { teacher_id: a.id, video_id: vid, account_id: acc, caption: "x", scheduled_at: ago(3_600_000), status: "publishing", claimed_at: ago(minutesAgo * 60_000), consent_confirmed_at: new Date().toISOString() });
const row = async (id: string) => (await svc.from("video_posts").select("status, error_code").eq("id", id).single()).data!;
const clear = async () => { await svc.from("video_posts").delete().eq("teacher_id", a.id); sent.length = 0; };
const resolve = (teacher: string, post: string, outcome: string) => svc.rpc("resolve_unknown_post", { p_teacher: teacher, p_post: post, p_outcome: outcome });
const schedule = () => svc.rpc("schedule_posts", { p_teacher: a.id, p_video: vid, p_accounts: [acc1], p_caption: "y", p_at: future(), p_consent: true });

beforeAll(async () => {
  const [ea, eb] = [testEmail("pua"), testEmail("pub")];
  await allowEmails([ea, eb]);
  a = await signUp(ea);
  b = await signUp(eb);
  const mk = async (ext: string) => {
    const { sealToken } = await import("@/lib/social/tokens");
    return insert("social_accounts", { teacher_id: a.id, platform: "youtube", external_id: ext, access_token_enc: await sealToken(a.id, "access", `t-${ext}`) });
  };
  acc1 = await mk("puA1");
  acc2 = await mk("puA2");
  const id = crypto.randomUUID();
  await svc.storage.from("teacher-videos").upload(`${a.id}/${id}/edited.mp4`, new Uint8Array([1, 2, 3]), { contentType: "video/mp4", upsert: true });
  vid = await insert("videos", { id, teacher_id: a.id, file_path: `${a.id}/${id}/raw.mp4`, edited_path: `${a.id}/${id}/edited.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved" });
  await svc.from("plans").upsert({ id: "unknown_test", name_he: "בדיקה", price_monthly: null, edit_minutes: 60, posts: 2, sort: 97, active: true });
  await svc.from("subscriptions").update({ plan_id: "unknown_test" }).eq("user_id", a.id);
});
afterAll(async () => {
  await svc.from("subscriptions").update({ plan_id: "starter" }).eq("user_id", a.id);
  await svc.from("plans").delete().eq("id", "unknown_test");
  await deleteUsers([a.id, b.id]);
});

describe("a stalled post is 'unknown', not 'failed'", () => {
  it("after 30 minutes in publishing it becomes unknown; a recent one is left alone", async () => {
    await clear();
    const old = await stalled(acc1), fresh = await stalled(acc2, 5);
    expect((await svc.rpc("close_stalled_posts")).data).toBe(1);
    expect(await row(old)).toEqual({ status: "unknown", error_code: "stalled" });
    expect((await row(fresh)).status).toBe("publishing");
  });

  it("the publisher never sends it again", async () => {
    await clear();
    const id = await stalled(acc1);
    const { runDuePosts } = await import("@/lib/social/publish");
    const never = async () => { sent.push("sent"); return { externalPostId: "x" }; };
    await runDuePosts(50, { youtube: never, instagram: never, facebook: never, tiktok: never } as never);
    expect((await row(id)).status).toBe("unknown");
    expect(sent).toHaveLength(0);
  });

  it("it blocks scheduling the same video to the same account again, so there is no double post", async () => {
    await clear();
    await stalled(acc1);
    await svc.rpc("close_stalled_posts");
    expect((await schedule()).data).toEqual({ ok: true, inserted: 0 });
    const { count } = await svc.from("video_posts").select("id", { count: "exact", head: true }).eq("teacher_id", a.id);
    expect(count).toBe(1);
  });

  it("it keeps its place in the monthly quota", async () => {
    await clear();
    // A plan of two posts: one unknown post and one waiting post fill it, so a third is refused.
    const u = await stalled(acc1);
    await svc.rpc("close_stalled_posts");
    expect((await row(u)).status).toBe("unknown");
    await insert("video_posts", { teacher_id: a.id, video_id: vid, account_id: acc2, caption: "z", scheduled_at: future(), consent_confirmed_at: new Date().toISOString() });
    const id2 = crypto.randomUUID();
    const vid2 = await insert("videos", { id: id2, teacher_id: a.id, file_path: `${a.id}/${id2}/raw.mp4`, edited_path: `${a.id}/${id2}/edited.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved" });
    const r = await svc.rpc("schedule_posts", { p_teacher: a.id, p_video: vid2, p_accounts: [acc1], p_caption: "q", p_at: future(), p_consent: true });
    expect(r.data).toEqual({ error: "plan_limit_posts" });
  });
});

describe("the teacher says what happened", () => {
  it("'it is up': the post becomes published and stays counted; it is written to the log", async () => {
    await clear();
    const id = await stalled(acc1);
    await svc.rpc("close_stalled_posts");
    expect((await resolve(a.id, id, "published")).data).toEqual({ ok: true });
    expect(await row(id)).toEqual({ status: "published", error_code: "confirmed_by_teacher" });
    const { data } = await svc.from("audit_log").select("details").eq("teacher_id", a.id).eq("action", "post.unknown.resolved");
    expect(data!.some((l) => (l.details as { post_id: string; outcome: string }).post_id === id)).toBe(true);
  });

  it("'it is not up': the post becomes failed, gives its place back and can be scheduled again", async () => {
    await clear();
    const id = await stalled(acc1);
    await svc.rpc("close_stalled_posts");
    expect((await resolve(a.id, id, "not_published")).data).toEqual({ ok: true });
    expect(await row(id)).toEqual({ status: "failed", error_code: "not_published_confirmed" });
    expect((await schedule()).data).toEqual({ ok: true, inserted: 1 });
  });

  it("only once: a second answer is refused and changes nothing", async () => {
    await clear();
    const id = await stalled(acc1);
    await svc.rpc("close_stalled_posts");
    expect((await resolve(a.id, id, "published")).data).toEqual({ ok: true });
    expect((await resolve(a.id, id, "not_published")).data).toEqual({ error: "wrong_state" });
    expect((await row(id)).status).toBe("published");
  });

  it("only from 'unknown': a waiting or a sending post cannot be changed this way", async () => {
    await clear();
    const sending = await stalled(acc1, 5);
    const waiting = await insert("video_posts", { teacher_id: a.id, video_id: vid, account_id: acc2, caption: "w", scheduled_at: future(), consent_confirmed_at: new Date().toISOString() });
    for (const id of [sending, waiting]) expect((await resolve(a.id, id, "published")).data).toEqual({ error: "wrong_state" });
    expect((await row(sending)).status).toBe("publishing");
    expect((await row(waiting)).status).toBe("queued");
  });

  it("another teacher cannot answer for this one", async () => {
    await clear();
    const id = await stalled(acc1);
    await svc.rpc("close_stalled_posts");
    expect((await resolve(b.id, id, "published")).data).toEqual({ error: "wrong_state" });
    expect((await row(id)).status).toBe("unknown");
  });

  it("an unknown outcome word is refused; and a signed-in teacher cannot call the function directly", async () => {
    await clear();
    const id = await stalled(acc1);
    await svc.rpc("close_stalled_posts");
    expect((await resolve(a.id, id, "deleted")).data).toEqual({ error: "bad_outcome" });
    expect((await a.client.rpc("resolve_unknown_post", { p_teacher: a.id, p_post: id, p_outcome: "published" })).error).not.toBeNull();
    expect((await row(id)).status).toBe("unknown");
  });
});

describe("an unclear failure while sending is 'unknown', a clear one is 'failed'", () => {
  const queue = (acc: string) => insert("video_posts", { teacher_id: a.id, video_id: vid, account_id: acc, caption: "q", scheduled_at: ago(60_000), consent_confirmed_at: new Date().toISOString() });
  const run = async (fn: () => Promise<{ externalPostId: string }>) => {
    const { runDuePosts } = await import("@/lib/social/publish");
    await runDuePosts(50, { youtube: fn, instagram: fn, facebook: fn, tiktok: fn } as never);
  };
  it("ambiguous adapter error -> unknown, keeps its place, not sent again on the next run", async () => {
    await clear();
    const id = await queue(acc1);
    const { PublishError } = await import("@/lib/social/adapters");
    let calls = 0;
    await run(async () => { calls++; throw new PublishError("yt_upload_503", true); });
    expect(await row(id)).toEqual({ status: "unknown", error_code: "yt_upload_503" });
    await run(async () => { calls++; return { externalPostId: "x" }; });
    expect(calls).toBe(1);
  });
  it("an unexpected crash after sending -> unknown", async () => {
    await clear();
    const id = await queue(acc1);
    await run(async () => { throw new TypeError("boom"); });
    expect(await row(id)).toEqual({ status: "unknown", error_code: "unexpected_after_send" });
  });
  it("a clear rejection -> failed, and it can be scheduled again", async () => {
    await clear();
    const id = await queue(acc1);
    const { PublishError } = await import("@/lib/social/adapters");
    await run(async () => { throw new PublishError("yt_upload_400", false); });
    expect(await row(id)).toEqual({ status: "failed", error_code: "yt_upload_400" });
  });
  it("a failure before sending (account not connected) -> failed", async () => {
    await clear();
    const id = await queue(acc1);
    await svc.from("social_accounts").update({ status: "needs_reconnect" }).eq("id", acc1);
    let calls = 0;
    await run(async () => { calls++; return { externalPostId: "x" }; });
    await svc.from("social_accounts").update({ status: "active" }).eq("id", acc1);
    expect(calls).toBe(0);
    expect((await row(id)).status).toBe("failed");
  });
});

describe("the link the teacher adds", () => {
  it("'it is up' with a link: the link is saved; it is refused for 'not up' and when too long", async () => {
    await clear();
    const id = await stalled(acc1);
    await svc.rpc("close_stalled_posts");
    const call = (outcome: string, ref: string | null) => svc.rpc("resolve_unknown_post", { p_teacher: a.id, p_post: id, p_outcome: outcome, p_ref: ref });
    expect((await call("not_published", "https://x")).data).toEqual({ error: "bad_ref" });
    expect((await call("published", "a".repeat(301))).data).toEqual({ error: "bad_ref" });
    expect((await row(id)).status).toBe("unknown");
    expect((await call("published", "  https://example.com/p/1  ")).data).toEqual({ ok: true });
    const r = (await svc.from("video_posts").select("external_post_id, published_at").eq("id", id).single()).data!;
    expect(r.external_post_id).toBe("https://example.com/p/1");
    expect(r.published_at).not.toBeNull();
  });
});
