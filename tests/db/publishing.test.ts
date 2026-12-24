import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

/**
 * Publishing, one teacher at a time. The networks are replaced by a recording stand-in, so nothing is sent anywhere.
 * What must hold: every post goes out with its own teacher's account and token, one teacher's failure never touches
 * another's posts, and the owner of every account and video is checked again at the moment of sending.
 */
const jar = vi.hoisted(() => ({ current: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar.current.entries()].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void jar.current.set(name, value),
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
process.env.SUPABASE_SECRET_KEY = SECRET;
process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");

const ORIGIN = "http://localhost:3000";
const svc = service();
type Who = "A" | "B";
const jars: Record<Who, Map<string, string>> = { A: new Map(), B: new Map() };
const as = (w: Who) => { jar.current = jars[w]; };
async function login(email: string, into: Map<string, string>) {
  const c = createServerClient(SUPA_URL, PUBLISHABLE, {
    cookies: { getAll: () => [...into.entries()].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => into.set(name, value)) },
  });
  const { error } = await c.auth.signInWithPassword({ email, password: "Passw0rd!x" });
  if (error) throw error;
}
const jsonReq = (path: string, json: unknown) =>
  new NextRequest(`${ORIGIN}${path}`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify(json) });
const insert = async (table: string, row: Record<string, unknown>) => {
  const r = await svc.from(table).insert(row).select("id").single();
  if (r.error) throw new Error(`${table}: ${r.error.message}`);
  return r.data.id as string;
};

let a: { id: string }, b: { id: string };
let accA: string, accB: string, accA2: string;
let vidA: string, vidB: string;
const past = () => new Date(Date.now() - 60_000).toISOString();
const sent: { externalId: string; token: string }[] = [];
const FAIL_FOR = new Set<string>();

async function fakeAdapters() {
  const { PublishError } = await import("@/lib/social/adapters");
  const one = async (i: { token: string; externalId: string }) => {
    if (FAIL_FOR.has(i.externalId)) throw new PublishError("yt_401");
    sent.push({ externalId: i.externalId, token: i.token });
    return { externalPostId: `ext-${i.externalId}` };
  };
  return { youtube: one, instagram: one, facebook: one, tiktok: one } as never;
}
async function account(teacher: string, externalId: string) {
  const { sealToken } = await import("@/lib/social/tokens");
  return insert("social_accounts", { teacher_id: teacher, platform: "youtube", external_id: externalId, access_token_enc: await sealToken(teacher, "access", `token-of-${externalId}`) });
}
async function approvedVideo(teacher: string) {
  const id = crypto.randomUUID();
  const path = `${teacher}/${id}/edited.mp4`;
  await svc.storage.from("teacher-videos").upload(path, new Uint8Array([1, 2, 3]), { contentType: "video/mp4", upsert: true });
  return insert("videos", { id, teacher_id: teacher, file_path: `${teacher}/${id}/raw.mp4`, edited_path: path, mime_type: "video/mp4", size_bytes: 3, status: "approved" });
}
const queue = (teacher: string, video: string, acc: string, extra: Record<string, unknown> = {}) =>
  insert("video_posts", { teacher_id: teacher, video_id: video, account_id: acc, caption: "x", scheduled_at: past(), consent_confirmed_at: new Date().toISOString(), ...extra });
const statusOf = async (id: string) => (await svc.from("video_posts").select("status, error_code").eq("id", id).single()).data!;
const clearPosts = async () => { await svc.from("video_posts").delete().in("teacher_id", [a.id, b.id]); sent.length = 0; FAIL_FOR.clear(); };

beforeAll(async () => {
  const [ea, eb] = [testEmail("pba"), testEmail("pbb")];
  await allowEmails([ea, eb]);
  const [ua, ub] = [await signUp(ea), await signUp(eb)];
  a = ua; b = ub;
  await login(ea, jars.A);
  await login(eb, jars.B);
  accA = await account(a.id, "chanA");
  accA2 = await account(a.id, "chanA2");
  accB = await account(b.id, "chanB");
  vidA = await approvedVideo(a.id);
  vidB = await approvedVideo(b.id);
  await svc.from("plans").upsert({ id: "pub_test", name_he: "בדיקה", price_monthly: null, edit_minutes: 60, posts: 2, sort: 98, active: true });
});
afterAll(async () => {
  await svc.from("subscriptions").update({ plan_id: "starter" }).in("user_id", [a.id, b.id]);
  await svc.from("plans").delete().eq("id", "pub_test");
  await deleteUsers([a.id, b.id]);
});

describe("each post goes out with its own teacher's account and token", () => {
  it("two teachers, three accounts: every post reaches exactly its own account, with its own token", async () => {
    await clearPosts();
    const { runDuePosts } = await import("@/lib/social/publish");
    const p1 = await queue(a.id, vidA, accA), p2 = await queue(a.id, vidA, accA2), p3 = await queue(b.id, vidB, accB);
    const r = await runDuePosts(50, await fakeAdapters());
    expect(r).toEqual({ published: 3, failed: 0 });
    expect(sent.map((s) => `${s.externalId}:${s.token}`).sort()).toEqual(["chanA2:token-of-chanA2", "chanA:token-of-chanA", "chanB:token-of-chanB"]);
    for (const id of [p1, p2, p3]) expect((await statusOf(id)).status).toBe("published");
  });

  it("running the publisher again sends nothing twice", async () => {
    const { runDuePosts } = await import("@/lib/social/publish");
    const before = sent.length;
    expect(await runDuePosts(50, await fakeAdapters())).toEqual({ published: 0, failed: 0 });
    expect(sent.length).toBe(before);
  });

  it("two publishers at the same moment: each post is sent once", async () => {
    await clearPosts();
    const { runDuePosts } = await import("@/lib/social/publish");
    for (let i = 0; i < 4; i++) await queue(a.id, await approvedVideo(a.id), accA);
    const ad = await fakeAdapters();
    await Promise.all([runDuePosts(50, ad), runDuePosts(50, ad), runDuePosts(50, ad)]);
    expect(sent).toHaveLength(4);
  });
});

describe("one teacher's failure does not touch another's posts", () => {
  it("an expired login on A's channel fails A's post and marks only that account; B's post is published", async () => {
    await clearPosts();
    const { runDuePosts } = await import("@/lib/social/publish");
    FAIL_FOR.add("chanA");
    const pa = await queue(a.id, vidA, accA), pa2 = await queue(a.id, vidA, accA2), pb = await queue(b.id, vidB, accB);
    const r = await runDuePosts(50, await fakeAdapters());
    expect(r).toEqual({ published: 2, failed: 1 });
    expect((await statusOf(pa)).status).toBe("failed");
    expect((await statusOf(pa2)).status).toBe("published"); // partial success is a normal state
    expect((await statusOf(pb)).status).toBe("published");
    const accs = (await svc.from("social_accounts").select("id, status").in("id", [accA, accA2, accB])).data!;
    expect(Object.fromEntries(accs.map((x) => [x.id, x.status]))).toEqual({ [accA]: "needs_reconnect", [accA2]: "active", [accB]: "active" });
    await svc.from("social_accounts").update({ status: "active" }).eq("id", accA);
  });

  it("a post whose account belongs to another teacher is refused at sending time, and nothing is sent", async () => {
    await clearPosts();
    const { runDuePosts } = await import("@/lib/social/publish");
    const bad = await queue(b.id, vidB, accA); // B's post pointing at A's account
    const bad2 = await queue(a.id, vidB, accA2); // A's post pointing at B's video
    await runDuePosts(50, await fakeAdapters());
    expect(await statusOf(bad)).toEqual({ status: "failed", error_code: "owner_mismatch" });
    expect(await statusOf(bad2)).toEqual({ status: "failed", error_code: "owner_mismatch" });
    expect(sent).toHaveLength(0);
  });

  it("a post stuck in publishing for an hour becomes unknown (it may be live) and is never sent again; a recent one is left alone", async () => {
    await clearPosts();
    const { runDuePosts } = await import("@/lib/social/publish");
    const old = await queue(a.id, vidA, accA, { status: "publishing", claimed_at: new Date(Date.now() - 3_600_000).toISOString() });
    const fresh = await queue(a.id, vidA, accA2, { status: "publishing", claimed_at: new Date().toISOString() });
    await runDuePosts(50, await fakeAdapters());
    expect(await statusOf(old)).toEqual({ status: "unknown", error_code: "stalled" });
    expect((await statusOf(fresh)).status).toBe("publishing");
    expect(sent).toHaveLength(0);
  });
});

describe("disconnecting an account", () => {
  it("cancels waiting posts, destroys the token, keeps published history, and is written to the log", async () => {
    await clearPosts();
    const acc = await account(a.id, "chanDisc");
    const waiting = await queue(a.id, vidA, acc, { scheduled_at: new Date(Date.now() + 86_400_000).toISOString() });
    const done = await queue(a.id, vidA, acc, { status: "published" });
    const { POST } = await import("@/app/social/disconnect/route");
    as("A");
    const res = await POST(jsonReq("/social/disconnect", { id: acc }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, cancelled: 1 });
    expect((await statusOf(waiting)).status).toBe("cancelled");
    expect((await statusOf(done)).status).toBe("published");
    const row = (await svc.from("social_accounts").select("status, access_token_enc, refresh_token_enc").eq("id", acc).single()).data!;
    expect(row).toEqual({ status: "disconnected", access_token_enc: "v1:revoked", refresh_token_enc: null });
    const log = (await svc.from("audit_log").select("details").eq("teacher_id", a.id).eq("action", "social.disconnected")).data!;
    expect(log.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(log)).not.toContain("token");
    // It cannot be used for new posts.
    const sched = await svc.rpc("schedule_posts", { p_teacher: a.id, p_video: vidA, p_accounts: [acc], p_caption: "", p_at: new Date(Date.now() + 3_600_000).toISOString(), p_consent: true });
    expect(sched.data).toEqual({ error: "no_accounts" });
  });

  it("another teacher cannot disconnect it, with the right id", async () => {
    const acc = await account(a.id, "chanKeep");
    const { POST } = await import("@/app/social/disconnect/route");
    as("B");
    expect((await POST(jsonReq("/social/disconnect", { id: acc }))).status).toBe(404);
    expect((await svc.from("social_accounts").select("status").eq("id", acc).single()).data!.status).toBe("active");
  });

  it("the browser cannot delete accounts any more", async () => {
    const ua = createServerClient(SUPA_URL, PUBLISHABLE, { cookies: { getAll: () => [...jars.A.entries()].map(([name, value]) => ({ name, value })), setAll: () => undefined } });
    const del = await ua.from("social_accounts").delete().eq("id", accA);
    expect(del.error).not.toBeNull();
    expect((await svc.from("social_accounts").select("id").eq("id", accA)).data).toHaveLength(1);
  });
});

describe("consent and quota around publishing", () => {
  const schedule = async (who: Who, video: string, accounts: string[], consent?: boolean) => {
    const { POST } = await import("@/app/videos/schedule/route");
    as(who);
    return POST(jsonReq("/videos/schedule", { videoId: video, accountIds: accounts, caption: "x", consent, at: new Date(Date.now() + 3_600_000).toISOString() }));
  };

  it("without the teacher's confirmation that everyone in the video agreed, nothing is scheduled", async () => {
    await clearPosts();
    expect((await schedule("A", vidA, [accA])).status).toBe(400);
    expect((await schedule("A", vidA, [accA], false)).status).toBe(400);
    expect((await svc.from("video_posts").select("id").eq("teacher_id", a.id)).data).toHaveLength(0);
    const ok = await schedule("A", vidA, [accA], true);
    expect(ok.status).toBe(200);
    const row = (await svc.from("video_posts").select("consent_confirmed_at").eq("teacher_id", a.id)).data!;
    expect(row[0].consent_confirmed_at).not.toBeNull();
  });

  it("failed posts give their place back, queued ones do not", async () => {
    await clearPosts();
    await svc.from("subscriptions").update({ plan_id: "pub_test" }).eq("user_id", b.id);
    const when = new Date(Date.now() + 3_600_000).toISOString();
    await queue(b.id, vidB, accB, { status: "failed", scheduled_at: when });
    await queue(b.id, vidB, accB, { status: "failed", scheduled_at: when });
    expect((await schedule("B", vidB, [accB], true)).status).toBe(200);
    const v2 = await approvedVideo(b.id), v3 = await approvedVideo(b.id);
    expect((await schedule("B", v2, [accB], true)).status).toBe(200);
    expect((await schedule("B", v3, [accB], true)).status).toBe(402);
  });
});
