import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

/**
 * Package limits under pressure. The limits protect real money (transcription, OCR) and the plan's promise.
 * Every test here runs the real route handler against a real database.
 *
 * Parallel requests are made deterministic: a barrier in planState holds every request until all of them have
 * started, so they all read the same "used so far" before any of them writes. That is the worst case, on purpose.
 */
const jar = vi.hoisted(() => ({ current: new Map<string, string>() }));
const barrier = vi.hoisted(() => ({ size: 0, arrived: 0, release: null as null | (() => void), gate: null as null | Promise<void> }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar.current.entries()].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void jar.current.set(name, value),
  }),
}));
vi.mock("@/lib/plans/usage", async (orig) => {
  const real = await orig<typeof import("@/lib/plans/usage")>();
  return {
    ...real,
    planState: async (...args: Parameters<typeof real.planState>) => {
      if (barrier.size > 0) {
        barrier.arrived += 1;
        if (barrier.arrived >= barrier.size) barrier.release?.();
        await barrier.gate;
      }
      return real.planState(...args);
    },
  };
});

process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
process.env.SUPABASE_SECRET_KEY = SECRET;
process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");

const ORIGIN = "http://localhost:3000";
const svc = service();
const arm = (n: number) => {
  barrier.size = n;
  barrier.arrived = 0;
  barrier.gate = new Promise<void>((res) => { barrier.release = res; });
};
const disarm = () => { barrier.size = 0; };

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
  disarm();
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
});

describe("scheduled posts: the monthly cap on posts", () => {
  let account: string;
  const videos: string[] = [];

  beforeAll(async () => {
    account = await insert("social_accounts", { teacher_id: b.id, platform: "youtube", external_id: "q1", access_token_enc: "v1:x:y:z" });
    for (let i = 0; i < 10; i++) videos.push(await insert("videos", { teacher_id: b.id, file_path: `${b.id}/q${i}.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved" }));
  });

  const schedule = async (videoId: string) => {
    const { POST } = await import("@/app/videos/schedule/route");
    as("B");
    return POST(jsonReq("/videos/schedule", { videoId, accountIds: [account], caption: "x", at: new Date(Date.now() + 3_600_000).toISOString() }));
  };
  const postCount = async () => (await svc.from("video_posts").select("id", { count: "exact", head: true }).eq("teacher_id", b.id)).count ?? 0;

  it("one after another: the first three go through and the fourth is refused (control)", async () => {
    disarm();
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) codes.push((await schedule(videos[i])).status);
    expect(codes).toEqual([200, 200, 200, 402]);
    expect(await postCount()).toBe(3);
  });

  it("six requests at the same moment, with three posts left in the month: no more than three are saved", async () => {
    await svc.from("video_posts").delete().eq("teacher_id", b.id);
    arm(6);
    const res = await Promise.all(videos.slice(4, 10).map((v) => schedule(v)));
    disarm();
    expect(res.filter((r) => r.status === 200).length).toBeLessThanOrEqual(3);
    expect(await postCount()).toBeLessThanOrEqual(3);
  });
});

describe("video minutes: the check before paid transcription", () => {
  const BYTES = new Uint8Array([1, 2, 3]);
  const mkUploaded = async (teacher: string, n: number) => {
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const id = crypto.randomUUID();
      const path = `${teacher}/${id}/raw.mp4`;
      await svc.storage.from("teacher-videos").upload(path, BYTES, { contentType: "video/mp4", upsert: true });
      ids.push(await insert("videos", { id, teacher_id: teacher, file_path: path, mime_type: "video/mp4", size_bytes: 3, status: "uploading" }));
    }
    return ids;
  };
  const finish = async (who: Who, id: string) => {
    const { POST } = await import("@/app/videos/finish/route");
    as(who);
    return POST(jsonReq("/videos/finish", { id }));
  };
  const statusOf = async (ids: string[]) => (await svc.from("videos").select("status").in("id", ids)).data!.map((r) => r.status as string);

  it("a teacher whose edited minutes are already used up is stopped (control)", async () => {
    await insert("videos", { teacher_id: c.id, file_path: `${c.id}/done.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "approved", duration_seconds: 120 });
    const [id] = await mkUploaded(c.id, 1);
    const res = await finish("C", id);
    expect(res.status).toBe(402);
    expect(await statusOf([id])).toEqual(["uploading"]);
  });

  it("KNOWN GAP, current behavior: videos uploaded before the first transcript is ready are not counted, so all pass a one-minute package", async () => {
    // Nothing here has a duration yet: the length is only known after transcription, which is the paid step.
    const ids = await mkUploaded(a.id, 4);
    for (const id of ids) expect((await finish("A", id)).status).toBe(200);
    // All four are queued for transcription on a package that allows one minute. When the gap is closed, this
    // test must change: it is the proof that the gap exists today.
    expect((await statusOf(ids)).filter((s) => s === "uploaded")).toHaveLength(4);
  });
});
