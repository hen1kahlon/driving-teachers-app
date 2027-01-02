import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

/**
 * Server-level isolation: the real route handlers are called with the cookies of teacher A, teacher B, or nobody.
 * Teacher B (and a signed-out visitor) use A's ids in the address and in the body; nothing of A may be returned or changed.
 * Each block also checks that A themself succeeds, so "blocked for everyone" cannot pass by accident.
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
process.env.CRON_SECRET = "test-cron-secret-0123456789";

type Who = "A" | "B" | "anon";
const jars: Record<Who, Map<string, string>> = { A: new Map(), B: new Map(), anon: new Map() };
const ORIGIN = "http://localhost:3000";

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

function req(path: string, init: { method?: string; json?: unknown; form?: Record<string, string>; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { origin: ORIGIN, ...(init.headers ?? {}) };
  let body: BodyInit | undefined;
  if (init.json !== undefined) { body = JSON.stringify(init.json); headers["content-type"] = "application/json"; }
  if (init.form) { body = new URLSearchParams(init.form); }
  return new NextRequest(`${ORIGIN}${path}`, { method: init.method ?? "GET", headers, body });
}
const as = (who: Who) => { jar.current = jars[who]; };
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

let ea: string, eb: string;
let a: { id: string }, b: { id: string };
const ids: Record<string, string> = {};
const svc = service();

beforeAll(async () => {
  [ea, eb] = [testEmail("sra"), testEmail("srb")];
  await allowEmails([ea, eb]);
  a = await signUp(ea);
  b = await signUp(eb);
  await login(ea, jars.A);
  await login(eb, jars.B);
  const month = "2026-12-01";
  const ins = async (table: string, row: Record<string, unknown>) => (await svc.from(table).insert(row).select("id").single().then((r) => { if (r.error) throw new Error(`${table}: ${r.error.message}`); return r.data!.id as string; }));
  const { encryptBytes } = await import("@/lib/crypto/envelope");
  const { getOrCreateDataKey } = await import("@/lib/teacher-secrets");
  const keyA = await getOrCreateDataKey(a.id);

  // A's video with an edited file, an approved video, an account and a queued post.
  ids.video = await ins("videos", { teacher_id: a.id, file_path: `${a.id}/v.mp4`, edited_path: `${a.id}/edited.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved", title: "x" });
  ids.video2 = await ins("videos", { teacher_id: a.id, file_path: `${a.id}/v2.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved" });
  ids.video3 = await ins("videos", { teacher_id: a.id, file_path: `${a.id}/v3.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved" });
  await svc.storage.from("teacher-videos").upload(`${a.id}/edited.mp4`, new Uint8Array([1, 2, 3]), { contentType: "video/mp4", upsert: true });
  await svc.storage.from("teacher-videos").upload(`${a.id}/v.mp4`, new Uint8Array([1, 2, 3]), { contentType: "video/mp4", upsert: true });
  ids.account = await ins("social_accounts", { teacher_id: a.id, platform: "youtube", external_id: "x", access_token_enc: "v1:x:y:z" });
  ids.post = await ins("video_posts", { teacher_id: a.id, video_id: ids.video, account_id: ids.account, scheduled_at: new Date(Date.now() + 86_400_000).toISOString() });
  // B's own approved video, to try to schedule it on A's account.
  ids.bVideo = await ins("videos", { teacher_id: b.id, file_path: `${b.id}/v.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved" });
  // A's lead.
  ids.lead = await ins("leads", { teacher_id: a.id, first_name: "דנה", phone: "0501234567", license: "A2" });
  // A's encrypted accountant package and expense page.
  ids.pkg = await ins("accountant_packages", { teacher_id: a.id, period_start: month, period_end: "2027-01-01", file_path: `${a.id}/pkg.zip`, file_size: 4 });
  await svc.storage.from("accountant-packages").upload(`${a.id}/pkg.zip`, encryptBytes(keyA, new Uint8Array([80, 75, 3, 4]), { teacherId: a.id, field: `package:${ids.pkg}` }), { contentType: "application/octet-stream", upsert: true });
  const up = await ins("expense_uploads", { teacher_id: a.id, file_kind: "pdf", file_sha256: "a".repeat(64), file_path: `${a.id}/x`, file_size: 1 });
  ids.page = await ins("expense_pages", { teacher_id: a.id, upload_id: up, page_index: 1, page_sha256: "b".repeat(64), image_path: `${a.id}/p.jpg`, month });
  await svc.storage.from("expense-files").upload(`${a.id}/p.jpg`, encryptBytes(keyA, new Uint8Array([255, 216, 255]), { teacherId: a.id, field: `expense_page:${ids.page}` }), { contentType: "application/octet-stream", upsert: true });
});

afterAll(async () => {
  for (const [bucket, paths] of [["teacher-videos", ["edited.mp4", "v.mp4"]], ["accountant-packages", ["pkg.zip"]], ["expense-files", ["p.jpg"]]] as const) {
    await svc.storage.from(bucket).remove(paths.map((p) => `${a.id}/${p}`));
  }
  await deleteUsers([a.id, b.id]);
});

describe("files and downloads", () => {
  it("video link: A gets a signed link, B and a visitor get nothing", async () => {
    const { GET } = await import("@/app/videos/[id]/file/route");
    as("A");
    const ok = await GET(req(`/videos/${ids.video}/file`), ctx(ids.video));
    expect(ok.status).toBeGreaterThanOrEqual(300);
    expect(ok.status).toBeLessThan(400);
    expect(ok.headers.get("location")).toContain("token=");
    as("B");
    const no = await GET(req(`/videos/${ids.video}/file`), ctx(ids.video));
    expect(no.status).toBe(404);
    expect(no.headers.get("location")).toBeNull();
    as("anon");
    expect((await GET(req(`/videos/${ids.video}/file`), ctx(ids.video))).status).toBe(401);
  });
  it("the original video: only A gets a link to it", async () => {
    const { GET } = await import("@/app/videos/[id]/file/route");
    const path = `/videos/${ids.video}/file?source=raw`;
    as("A");
    const location = (await GET(req(path), ctx(ids.video))).headers.get("location");
    expect(location).toContain("/v.mp4");
    expect(location).toContain("token=");
    as("B");
    expect((await GET(req(path), ctx(ids.video))).status).toBe(404);
    as("anon");
    expect((await GET(req(path), ctx(ids.video))).status).toBe(401);
  });
  it("the name of a video: only A can change it", async () => {
    const { POST } = await import("@/app/videos/title/route");
    const send = async (title: string) => (await POST(req("/videos/title", { method: "POST", json: { id: ids.video, title } }))).status;
    const name = async () => (await svc.from("videos").select("title").eq("id", ids.video).single()).data?.title;
    as("B");
    expect(await send("של מישהו אחר")).toBe(404);
    as("anon");
    expect(await send("של אורח")).toBe(401);
    expect(await name()).toBe("x");
    as("A");
    expect(await send("  ")).toBe(400);
    expect(await send("חניה במקביל")).toBe(200);
    expect(await name()).toBe("חניה במקביל");
  });
  it("accountant package: A downloads, B and a visitor do not", async () => {
    const { GET } = await import("@/app/accountant/[id]/download/route");
    as("A");
    const ok = await GET(req(`/accountant/${ids.pkg}/download`), ctx(ids.pkg));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/zip");
    as("B");
    expect((await GET(req(`/accountant/${ids.pkg}/download`), ctx(ids.pkg))).status).toBe(404);
    as("anon");
    expect((await GET(req(`/accountant/${ids.pkg}/download`), ctx(ids.pkg))).status).toBe(401);
  });
  it("expense page image: A sees it, B and a visitor do not", async () => {
    const { GET } = await import("@/app/expenses/page/[id]/image/route");
    as("A");
    const ok = await GET(req(`/expenses/page/${ids.page}/image`), ctx(ids.page));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/jpeg");
    as("B");
    expect((await GET(req(`/expenses/page/${ids.page}/image`), ctx(ids.page))).status).toBe(404);
    as("anon");
    expect((await GET(req(`/expenses/page/${ids.page}/image`), ctx(ids.page))).status).toBe(401);
  });
});

describe("videos and publishing", () => {
  it("B cannot delete A's video; A can delete their own", async () => {
    const { POST } = await import("@/app/videos/delete/route");
    as("B");
    expect((await POST(req("/videos/delete", { method: "POST", json: { id: ids.video3 } }))).status).toBe(404);
    expect((await svc.from("videos").select("id").eq("id", ids.video3)).data).toHaveLength(1);
    as("anon");
    expect((await POST(req("/videos/delete", { method: "POST", json: { id: ids.video3 } }))).status).toBe(401);
    expect((await svc.from("videos").select("id").eq("id", ids.video3)).data).toHaveLength(1);
    as("A");
    expect((await POST(req("/videos/delete", { method: "POST", json: { id: ids.video3 } }))).status).toBe(200);
    expect((await svc.from("videos").select("id").eq("id", ids.video3)).data).toHaveLength(0);
  });
  it("deleting a video removes the original and the edited file from storage", async () => {
    const dir = `${a.id}/${crypto.randomUUID()}`;
    const files = svc.storage.from("teacher-videos");
    for (const name of ["raw.mp4", "edited.mp4"]) expect((await files.upload(`${dir}/${name}`, new Uint8Array([1, 2, 3]), { contentType: "video/mp4" })).error).toBeNull();
    const { data } = await svc.from("videos").insert({ teacher_id: a.id, file_path: `${dir}/raw.mp4`, edited_path: `${dir}/edited.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "ready" }).select("id").single();
    expect((await files.list(dir)).data).toHaveLength(2);
    const { POST } = await import("@/app/videos/delete/route");
    as("A");
    expect((await POST(req("/videos/delete", { method: "POST", json: { id: data!.id } }))).status).toBe(200);
    expect((await files.list(dir)).data).toHaveLength(0);
  });
  it("B cannot schedule A's video, nor post to A's account with their own video", async () => {
    const { POST } = await import("@/app/videos/schedule/route");
    const at = new Date(Date.now() + 3600_000).toISOString();
    as("B");
    expect((await POST(req("/videos/schedule", { method: "POST", json: { videoId: ids.video2, accountIds: [ids.account], caption: "x", consent: true, at } }))).status).toBe(404);
    expect((await POST(req("/videos/schedule", { method: "POST", json: { videoId: ids.bVideo, accountIds: [ids.account], caption: "x", consent: true, at } }))).status).toBe(400);
    as("anon");
    expect((await POST(req("/videos/schedule", { method: "POST", json: { videoId: ids.video2, accountIds: [ids.account], caption: "x", consent: true, at } }))).status).toBe(401);
    expect((await svc.from("video_posts").select("id").eq("video_id", ids.video2)).data).toHaveLength(0);
    expect((await svc.from("video_posts").select("id").eq("teacher_id", b.id)).data).toHaveLength(0);
    as("A");
    const ok = await POST(req("/videos/schedule", { method: "POST", json: { videoId: ids.video2, accountIds: [ids.account], caption: "x", consent: true, at } }));
    expect(ok.status).toBe(200);
  });
  it("B cannot cancel A's scheduled post; A can", async () => {
    const { POST } = await import("@/app/videos/unschedule/route");
    as("B");
    expect((await POST(req("/videos/unschedule", { method: "POST", json: { id: ids.post } }))).status).toBe(404);
    as("anon");
    expect((await POST(req("/videos/unschedule", { method: "POST", json: { id: ids.post } }))).status).toBe(401);
    expect((await svc.from("video_posts").select("status").eq("id", ids.post).single()).data?.status).toBe("queued");
    as("A");
    expect((await POST(req("/videos/unschedule", { method: "POST", json: { id: ids.post } }))).status).toBe(200);
    expect((await svc.from("video_posts").select("status").eq("id", ids.post).single()).data?.status).toBe("cancelled");
  });
});

describe("leads", () => {
  const act = async (who: Who, form: Record<string, string>) => {
    const { POST } = await import("@/app/leads/action/route");
    as(who);
    return POST(req("/leads/action", { method: "POST", form }));
  };
  it("B cannot answer, change or delete A's lead, and is never sent to A's WhatsApp", async () => {
    const reply = await act("B", { intent: "reply", id: ids.lead });
    expect(reply.headers.get("location") ?? "").not.toContain("wa.me");
    await act("B", { intent: "status", id: ids.lead, status: "closed" });
    await act("B", { intent: "delete", id: ids.lead });
    const { data } = await svc.from("leads").select("status, first_response_at").eq("id", ids.lead).single();
    expect(data).toEqual({ status: "new", first_response_at: null });
  });
  it("a visitor cannot use the lead actions", async () => {
    const r = await act("anon", { intent: "delete", id: ids.lead });
    expect(r.status).toBe(401);
    expect((await svc.from("leads").select("id").eq("id", ids.lead)).data).toHaveLength(1);
  });
  it("a cross-site request is refused even with A's cookies", async () => {
    const { POST } = await import("@/app/leads/action/route");
    as("A");
    const r = await POST(new NextRequest(`${ORIGIN}/leads/action`, { method: "POST", headers: { origin: "https://evil.example" }, body: new URLSearchParams({ intent: "delete", id: ids.lead }) }));
    expect(r.status).toBe(403);
    expect((await svc.from("leads").select("id").eq("id", ids.lead)).data).toHaveLength(1);
  });
  it("A can answer on WhatsApp and the lead is marked", async () => {
    const r = await act("A", { intent: "reply", id: ids.lead });
    expect(r.headers.get("location")).toContain("https://wa.me/972501234567");
    expect((await svc.from("leads").select("status").eq("id", ids.lead).single()).data?.status).toBe("contacted");
  });
});

describe("scheduled jobs", () => {
  it("need the shared secret: no secret, a wrong secret, or a login redirect all fail", async () => {
    const pub = await import("@/app/api/publish/run/route");
    const purge = await import("@/app/api/leads/purge/route");
    for (const handler of [pub.POST, purge.POST]) {
      as("A"); // even a signed-in teacher cannot run them
      expect((await handler(req("/x", { method: "POST" }))).status).toBe(403);
      expect((await handler(req("/x", { method: "POST", headers: { authorization: "Bearer nope" } }))).status).toBe(403);
      expect((await handler(req("/x", { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}x` } }))).status).toBe(403);
    }
    expect((await svc.from("leads").select("id").eq("id", ids.lead)).data).toHaveLength(1);
  });
  it("with the secret the purge deletes only expired leads", async () => {
    const purge = await import("@/app/api/leads/purge/route");
    const old = (await svc.from("leads").insert({ teacher_id: a.id, first_name: "ישן", phone: "0502222222", license: "B" }).select("id").single()).data!.id;
    await svc.from("leads").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", old);
    const r = await purge.POST(req("/api/leads/purge", { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    expect(r.status).toBe(200);
    expect((await svc.from("leads").select("id").eq("id", old)).data).toHaveLength(0);
    expect((await svc.from("leads").select("id").eq("id", ids.lead)).data).toHaveLength(1);
  });
  it("the publisher with the secret runs and does not touch a post that is not yet due", async () => {
    const pub = await import("@/app/api/publish/run/route");
    const before = (await svc.from("video_posts").select("id, status").eq("video_id", ids.video2)).data;
    const r = await pub.POST(req("/api/publish/run", { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    expect(r.status).toBe(200);
    expect((await svc.from("video_posts").select("id, status").eq("video_id", ids.video2)).data).toEqual(before);
  });
});
