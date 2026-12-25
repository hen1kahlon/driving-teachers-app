import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

/**
 * Package limits under pressure. The limits protect real money (transcription, OCR) and the plan's promise.
 * Every test here runs the real route handler against a real database.
 *
 * Parallel requests are real: they are all fired at once and the database must still hold the line.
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
type Who = "A" | "B" | "C";
const jars: Record<Who, Map<string, string>> = { A: new Map(), B: new Map(), C: new Map() };
const as = (who: Who) => { jar.current = jars[who]; };
async function login(email: string, into: Map<string, string>) {
  const c = createServerClient(SUPA_URL, PUBLISHABLE, {
    cookies: {
      getAll: () => [...into.entries()].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => into.set(name, value)),
    },
  });
  const { error } = await c.auth.signInWithPassword({ email, password: "Passw0rd!x" });
  if (error) throw error;
}
const jsonReq = (path: string, json: unknown) =>
  new NextRequest(`${ORIGIN}${path}`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify(json) });

let a: { id: string; client: Awaited<ReturnType<typeof signUp>>["client"] }, b: { id: string }, c: { id: string };
const insert = async (table: string, row: Record<string, unknown>) => {
  const r = await svc.from(table).insert(row).select("id").single();
  if (r.error) throw new Error(`${table}: ${r.error.message}`);
  return r.data.id as string;
};

beforeAll(async () => {
  const [ea, eb, ec] = [testEmail("qla"), testEmail("qlb"), testEmail("qlc")];
  await allowEmails([ea, eb, ec]);
  a = await signUp(ea);
  b = await signUp(eb);
  c = await signUp(ec);
  await login(ea, jars.A);
  await login(eb, jars.B);
  await login(ec, jars.C);
  // A small test package: one minute of editing, three posts.
  await svc.from("plans").upsert({ id: "quota_test", name_he: "בדיקה", price_monthly: null, edit_minutes: 1, posts: 3, sort: 99, active: true });
  await svc.from("subscriptions").update({ plan_id: "quota_test" }).in("user_id", [a.id, b.id, c.id]);
});

afterAll(async () => {
  await svc.from("app_settings").update({ value: 150 }).eq("key", "ocr_monthly_cap");
  await svc.from("subscriptions").update({ plan_id: "starter" }).in("user_id", [a.id, b.id, c.id]);
  await svc.from("plans").delete().eq("id", "quota_test");
  await deleteUsers([a.id, b.id, c.id]);
});

describe("OCR pages: the monthly cap holds under parallel requests", () => {
  it("20 pages asked at once with a cap of 5: exactly 5 are taken", async () => {
    await svc.from("app_settings").update({ value: 5 }).eq("key", "ocr_monthly_cap");
    const results = await Promise.all(Array.from({ length: 20 }, () => a.client.rpc("reserve_ocr_page")));
    const got = results.map((r) => r.data as number);
    expect(got.filter((n) => n > 0)).toHaveLength(5);
    expect(got.filter((n) => n === -1)).toHaveLength(15);
    expect(new Set(got.filter((n) => n > 0)).size).toBe(5);
    const { data } = await svc.from("ocr_usage").select("pages").eq("teacher_id", a.id);
    expect(data).toEqual([{ pages: 5 }]);
  });

  it("a refund gives one place back; a teacher cannot do it, not even for themselves", async () => {
    expect((await a.client.rpc("refund_ocr_page", { p_teacher: a.id })).error).not.toBeNull();
    expect((await a.client.rpc("reserve_ocr_page")).data).toBe(-1);
    expect((await svc.rpc("refund_ocr_page", { p_teacher: a.id })).data).toBe(true);
    expect((await a.client.rpc("reserve_ocr_page")).data).toBe(5);
    expect((await a.client.rpc("reserve_ocr_page")).data).toBe(-1);
  });

  it("refunds stop after one full allowance in a month, and never go below zero", async () => {
    // One was given back above, so four are left with a cap of 5.
    const again: unknown[] = [];
    for (let i = 0; i < 5; i++) {
      again.push((await svc.rpc("refund_ocr_page", { p_teacher: a.id })).data);
      await a.client.rpc("reserve_ocr_page");
    }
    expect(again).toEqual([true, true, true, true, false]);
    expect((await svc.rpc("refund_ocr_page", { p_teacher: c.id })).data).toBe(false);
  });

  it("a page whose file cannot be read stays waiting and does not use the allowance", async () => {
    const upload = await insert("expense_uploads", { teacher_id: b.id, file_kind: "pdf", file_sha256: "a".repeat(64), file_path: `${b.id}/x`, file_size: 1 });
    const page = await insert("expense_pages", { teacher_id: b.id, upload_id: upload, page_index: 1, page_sha256: "b".repeat(64), image_path: `${b.id}/missing.jpg`, month: "2026-12-01" });
    process.env.OCR_PROVIDER = "fixtures";
    try {
      const { POST } = await import("@/app/expenses/process/route");
      as("B");
      const res = await POST(jsonReq("/expenses/process", {}));
      expect(await res.json()).toMatchObject({ processed: 0, failed: true, capReached: false });
    } finally {
      delete process.env.OCR_PROVIDER;
    }
    expect((await svc.from("expense_pages").select("status").eq("id", page).single()).data).toEqual({ status: "pending" });
    expect((await svc.from("ocr_usage").select("pages, refunded").eq("teacher_id", b.id)).data).toEqual([{ pages: 0, refunded: 1 }]);
    await svc.from("expense_uploads").delete().eq("id", upload);
  });
});

describe("scheduled posts: the monthly cap on posts", () => {
  let account: string;
  let otherAccount: string;
  const videos: string[] = [];
  const nextMonth = () => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() + 1, 15); d.setUTCHours(9, 0, 0, 0); return d.toISOString(); };

  beforeAll(async () => {
    account = await insert("social_accounts", { teacher_id: b.id, platform: "youtube", external_id: "q1", access_token_enc: "v1:x:y:z" });
    otherAccount = await insert("social_accounts", { teacher_id: c.id, platform: "youtube", external_id: "q2", access_token_enc: "v1:x:y:z" });
    for (let i = 0; i < 10; i++) videos.push(await insert("videos", { teacher_id: b.id, file_path: `${b.id}/q${i}.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved" }));
  });

  const schedule = async (videoId: string, accountIds = [account]) => {
    const { POST } = await import("@/app/videos/schedule/route");
    as("B");
    return POST(jsonReq("/videos/schedule", { videoId, accountIds, caption: "x", consent: true, at: new Date(Date.now() + 3_600_000).toISOString() }));
  };
  const postCount = async () => (await svc.from("video_posts").select("id", { count: "exact", head: true }).eq("teacher_id", b.id).neq("status", "cancelled")).count ?? 0;
  const rpcSchedule = (video: string, at: string, accounts = [account]) =>
    svc.rpc("schedule_posts", { p_teacher: b.id, p_video: video, p_accounts: accounts, p_caption: "x", p_at: at, p_consent: true });

  it("one after another: the first three go through and the fourth is refused (control)", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) codes.push((await schedule(videos[i])).status);
    expect(codes).toEqual([200, 200, 200, 402]);
    expect(await postCount()).toBe(3);
  });

  it("six requests at the same moment, with three posts left in the month: no more than three are saved", async () => {
    await svc.from("video_posts").delete().eq("teacher_id", b.id);
    const res = await Promise.all(videos.slice(4, 10).map((v) => schedule(v)));
    expect(res.filter((r) => r.status === 200).length).toBe(3);
    expect(res.filter((r) => r.status === 402).length).toBe(3);
    expect(await postCount()).toBe(3);
  });

  it("sending the same request again does not double-book or use the quota twice", async () => {
    await svc.from("video_posts").delete().eq("teacher_id", b.id);
    const first = await schedule(videos[0]);
    const again = await schedule(videos[0]);
    expect(first.status).toBe(200);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ ok: true, count: 0 });
    expect(await postCount()).toBe(1);
  });

  it("a cancelled post gives its place back", async () => {
    await svc.from("video_posts").delete().eq("teacher_id", b.id);
    for (let i = 0; i < 3; i++) expect((await schedule(videos[i])).status).toBe(200);
    expect((await schedule(videos[3])).status).toBe(402);
    await svc.from("video_posts").update({ status: "cancelled" }).eq("video_id", videos[0]);
    expect((await schedule(videos[3])).status).toBe(200);
  });

  it("the month is the planned publish month in Israel: next month has its own quota", async () => {
    await svc.from("video_posts").delete().eq("teacher_id", b.id);
    for (let i = 0; i < 3; i++) expect((await rpcSchedule(videos[i], nextMonth())).data).toMatchObject({ ok: true });
    expect((await rpcSchedule(videos[3], nextMonth())).data).toEqual({ error: "plan_limit_posts" });
    // This month is still empty.
    expect((await rpcSchedule(videos[3], new Date(Date.now() + 3_600_000).toISOString())).data).toMatchObject({ ok: true });
  });

  it("another teacher's video or account cannot be used, even with a valid request", async () => {
    await svc.from("video_posts").delete().eq("teacher_id", b.id);
    const foreignVideo = await insert("videos", { teacher_id: c.id, file_path: `${c.id}/f.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved" });
    expect((await rpcSchedule(foreignVideo, new Date(Date.now() + 3_600_000).toISOString())).data).toEqual({ error: "not_found" });
    expect((await rpcSchedule(videos[0], new Date(Date.now() + 3_600_000).toISOString(), [otherAccount])).data).toEqual({ error: "no_accounts" });
    expect(await postCount()).toBe(0);
  });

  it("a signed-in teacher cannot call the quota functions directly", async () => {
    const at = new Date(Date.now() + 3_600_000).toISOString();
    const r1 = await a.client.rpc("schedule_posts", { p_teacher: a.id, p_video: videos[0], p_accounts: [account], p_caption: "", p_at: at, p_consent: true });
    const r2 = await a.client.rpc("claim_video_minutes", { p_video: videos[0], p_seconds: 5 });
    const r3 = await a.client.rpc("refund_video_minutes", { p_video: videos[0] });
    const r4 = await a.client.rpc("purge_stale_uploads");
    for (const r of [r1, r2, r3, r4]) expect(r.error).not.toBeNull();
  });
});

describe("video minutes: claimed atomically before anything is paid for", () => {
  const BYTES = new Uint8Array([1, 2, 3]);
  const mkVideo = async (teacher: string, status = "uploaded") => {
    const id = crypto.randomUUID();
    return insert("videos", { id, teacher_id: teacher, file_path: `${teacher}/${id}/raw.mp4`, mime_type: "video/mp4", size_bytes: 3, status });
  };
  const claim = (id: string, seconds: number) => svc.rpc("claim_video_minutes", { p_video: id, p_seconds: seconds });
  const clearVideos = async (teacher: string) => { await svc.from("videos").delete().eq("teacher_id", teacher); };

  it("a teacher whose edited minutes are already used up is stopped at upload end (control)", async () => {
    await insert("videos", { teacher_id: c.id, file_path: `${c.id}/done.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved", duration_seconds: 120 });
    const id = crypto.randomUUID();
    const path = `${c.id}/${id}/raw.mp4`;
    await svc.storage.from("teacher-videos").upload(path, BYTES, { contentType: "video/mp4", upsert: true });
    await insert("videos", { id, teacher_id: c.id, file_path: path, mime_type: "video/mp4", size_bytes: 3, status: "uploading" });
    const { POST } = await import("@/app/videos/finish/route");
    as("C");
    const res = await POST(jsonReq("/videos/finish", { id }));
    expect(res.status).toBe(402);
    await clearVideos(c.id);
  });

  it("four videos of 30 seconds claimed at the same moment on a one-minute package: exactly two get in", async () => {
    await clearVideos(a.id);
    const ids = await Promise.all([1, 2, 3, 4].map(() => mkVideo(a.id)));
    const res = await Promise.all(ids.map((id) => claim(id, 30)));
    const oks = res.filter((r) => (r.data as { ok?: boolean }).ok);
    const refused = res.filter((r) => (r.data as { error?: string }).error === "plan_limit_minutes");
    expect(oks).toHaveLength(2);
    expect(refused).toHaveLength(2);
  });

  it("claiming the same video twice takes the minutes once", async () => {
    await clearVideos(a.id);
    const id = await mkVideo(a.id);
    expect((await claim(id, 40)).data).toEqual({ ok: true });
    expect((await claim(id, 40)).data).toEqual({ ok: true, already: true });
    const other = await mkVideo(a.id);
    expect((await claim(other, 21)).data).toEqual({ error: "plan_limit_minutes" }); // 40 + 21 > 60
    expect((await claim(other, 20)).data).toEqual({ ok: true });
  });

  it("seconds count as they are: 61 seconds do not fit a one-minute package", async () => {
    await clearVideos(a.id);
    const id = await mkVideo(a.id);
    expect((await claim(id, 61)).data).toEqual({ error: "plan_limit_minutes" });
    expect((await claim(id, 60)).data).toEqual({ ok: true });
  });

  it("a refund gives the minutes back once, and is written to the log", async () => {
    await clearVideos(a.id);
    const id = await mkVideo(a.id);
    expect((await claim(id, 60)).data).toEqual({ ok: true });
    const full = await mkVideo(a.id);
    expect((await claim(full, 10)).data).toEqual({ error: "plan_limit_minutes" });
    expect((await svc.rpc("refund_video_minutes", { p_video: id })).data).toBe(true);
    expect((await svc.rpc("refund_video_minutes", { p_video: id })).data).toBe(false);
    expect((await claim(full, 10)).data).toEqual({ ok: true });
    const { data } = await svc.from("audit_log").select("action, details").eq("teacher_id", a.id).eq("action", "video.minutes.refunded");
    expect(data).toHaveLength(1);
    expect(Object.keys(data![0].details as object).sort()).toEqual(["reason", "seconds", "video_id"]);
  });

  it("repeated failures cannot become endless free transcriptions: three claims per video, then it is refused", async () => {
    await clearVideos(a.id);
    const id = await mkVideo(a.id);
    for (let i = 0; i < 3; i++) {
      expect((await claim(id, 10)).data).toEqual({ ok: true });
      expect((await svc.rpc("refund_video_minutes", { p_video: id })).data).toBe(true);
    }
    expect((await claim(id, 10)).data).toEqual({ error: "too_many_attempts" });
  });

  it("minutes belong to the teacher: another teacher's use does not count", async () => {
    await clearVideos(a.id);
    await clearVideos(b.id);
    expect((await claim(await mkVideo(a.id), 60)).data).toEqual({ ok: true });
    expect((await claim(await mkVideo(b.id), 60)).data).toEqual({ ok: true });
  });

  it("a month ago does not count: only minutes claimed this Israeli month", async () => {
    await clearVideos(a.id);
    const old = await mkVideo(a.id);
    await svc.from("videos").update({ claimed_seconds: 60, claimed_at: new Date(Date.now() - 45 * 86_400_000).toISOString() }).eq("id", old);
    expect((await claim(await mkVideo(a.id), 60)).data).toEqual({ ok: true });
  });
});

describe("open uploads: a temporary cap and cleaning up", () => {
  const start = async (who: Who) => {
    const { POST } = await import("@/app/videos/start/route");
    as(who);
    return POST(jsonReq("/videos/start", { name: "a.mp4", size: 1000, type: "video/mp4" }));
  };

  it("a fourth open upload is refused, and a finished one frees a place", async () => {
    await svc.from("videos").delete().eq("teacher_id", c.id);
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) codes.push((await start("C")).status);
    expect(codes).toEqual([200, 200, 200, 429]);
    const { data } = await svc.from("videos").select("id").eq("teacher_id", c.id).limit(1);
    await svc.from("videos").update({ status: "uploaded" }).eq("id", data![0].id);
    expect((await start("C")).status).toBe(200);
  });

  it("six uploads started at the same moment: only three get in", async () => {
    await svc.from("videos").delete().eq("teacher_id", c.id);
    const res = await Promise.all(Array.from({ length: 6 }, () => start("C")));
    expect(res.filter((r) => r.status === 200)).toHaveLength(3);
    expect(res.filter((r) => r.status === 429)).toHaveLength(3);
  });

  it("uploads left open for more than 24 hours are removed, newer ones and finished ones stay", async () => {
    await svc.from("videos").delete().eq("teacher_id", c.id);
    const mk = (status: string, hoursAgo: number) =>
      insert("videos", { teacher_id: c.id, file_path: `${c.id}/${crypto.randomUUID()}.mp4`, mime_type: "video/mp4", size_bytes: 3, status, created_at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString() });
    const stale = await mk("uploading", 30);
    const fresh = await mk("uploading", 2);
    const done = await mk("uploaded", 30);
    const { data } = await svc.rpc("purge_stale_uploads");
    expect((data as { file_path: string }[]).filter((r) => r.file_path.startsWith(`${c.id}/`))).toHaveLength(1);
    const left = (await svc.from("videos").select("id").eq("teacher_id", c.id)).data!.map((r) => r.id);
    expect(left.sort()).toEqual([fresh, done].sort());
    expect(left).not.toContain(stale);
  });
});
