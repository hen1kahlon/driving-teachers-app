import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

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
process.env.SUPPORT_CODE_KEY = "test-support-code-key-0123456789abcdef";
process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");

type Who = "A" | "B" | "anon";
const jars: Record<Who, Map<string, string>> = { A: new Map(), B: new Map(), anon: new Map() };
const ORIGIN = "http://localhost:3000";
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
  return c;
}
const post = (id: string, headers: Record<string, string> = {}) =>
  new NextRequest(`${ORIGIN}/support/seen`, { method: "POST", headers: { origin: ORIGIN, referer: `${ORIGIN}/home`, ...headers }, body: new URLSearchParams({ id }) });

const svc = service();
let a: { id: string }, b: { id: string };
let clientA: Awaited<ReturnType<typeof login>>;
const ids: Record<string, string> = {};
const seenAt = async (id: string) => (await svc.from("support_grants").select("teacher_seen_at").eq("id", id).single()).data!.teacher_seen_at as string | null;

beforeAll(async () => {
  const [ea, eb] = [testEmail("sna"), testEmail("snb")];
  await allowEmails([ea, eb]);
  a = await signUp(ea);
  b = await signUp(eb);
  clientA = await login(ea, jars.A);
  await login(eb, jars.B);
  const mk = async (tag: string, extra: Record<string, unknown>) => {
    const { data, error } = await svc.from("support_grants").insert({ teacher_id: a.id, code_hash: tag.repeat(64).slice(0, 64), scopes: ["expenses"], ...extra }).select("id").single();
    if (error) throw error;
    ids[tag] = data.id;
  };
  const now = Date.now();
  await mk("1", { redeemed_at: new Date(now - 600_000).toISOString(), access_expires_at: new Date(now + 600_000).toISOString() });
  await mk("2", { redeemed_at: new Date(now - 600_000).toISOString(), access_expires_at: new Date(now - 60_000).toISOString() });
  await mk("3", {}); // never redeemed
});

afterAll(async () => {
  await deleteUsers([a.id, b.id]);
});

describe("marking a support session as seen", () => {
  it("another teacher, a visitor and a cross-site request change nothing", async () => {
    const { POST } = await import("@/app/support/seen/route");
    as("B");
    await POST(post(ids["2"]));
    as("anon");
    expect((await POST(post(ids["2"]))).status).toBeGreaterThanOrEqual(401);
    as("A");
    expect((await POST(post(ids["2"], { origin: "https://evil.example" }))).status).toBe(403);
    expect(await seenAt(ids["2"])).toBeNull();
  });

  it("a code that was never redeemed cannot be marked, and a bad id does nothing", async () => {
    const { POST } = await import("@/app/support/seen/route");
    as("A");
    await POST(post(ids["3"]));
    await POST(post("not-an-id"));
    await POST(post("00000000-0000-0000-0000-000000000000"));
    expect(await seenAt(ids["3"])).toBeNull();
  });

  it("the owner marks it once, and a second press does not move the time", async () => {
    const { POST } = await import("@/app/support/seen/route");
    as("A");
    const res = await POST(post(ids["2"]));
    expect(res.status).toBe(303);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/home");
    const first = await seenAt(ids["2"]);
    expect(first).not.toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    await POST(post(ids["2"]));
    expect(await seenAt(ids["2"])).toBe(first);
    const { data } = await svc.from("audit_log").select("id").eq("teacher_id", a.id).eq("action", "support.notice.seen");
    expect(data).toHaveLength(1);
  });

  it("a session that is still open can be marked, and it stays open", async () => {
    const { POST } = await import("@/app/support/seen/route");
    as("A");
    await POST(post(ids["1"]));
    expect(await seenAt(ids["1"])).not.toBeNull();
    const { data } = await svc.from("support_grants").select("revoked_at, scopes").eq("id", ids["1"]).single();
    expect(data!.revoked_at).toBeNull();
    expect(data!.scopes).toEqual(["expenses"]);
  });
});

describe("the time cannot be forged or undone", () => {
  it("the teacher cannot write it directly", async () => {
    const r = await clientA.from("support_grants").update({ teacher_seen_at: new Date().toISOString() }).eq("id", ids["3"]);
    expect(r.error).not.toBeNull();
    expect(await seenAt(ids["3"])).toBeNull();
  });

  it("once set, nobody can clear it or move it, not even the server key", async () => {
    const first = await seenAt(ids["2"]);
    expect((await svc.from("support_grants").update({ teacher_seen_at: null }).eq("id", ids["2"])).error).not.toBeNull();
    expect((await svc.from("support_grants").update({ teacher_seen_at: new Date(0).toISOString() }).eq("id", ids["2"])).error).not.toBeNull();
    expect(await seenAt(ids["2"])).toBe(first);
  });

  it("the teacher reads it back on their own grants only", async () => {
    const mine = await clientA.from("support_grants").select("id, teacher_seen_at").in("id", [ids["1"], ids["2"]]);
    expect(mine.data).toHaveLength(2);
    const other = await createServerClient(SUPA_URL, PUBLISHABLE, {
      cookies: { getAll: () => [...jars.B.entries()].map(([name, value]) => ({ name, value })), setAll: () => {} },
    }).from("support_grants").select("id").in("id", [ids["1"], ids["2"]]);
    expect(other.data).toEqual([]);
  });
});
