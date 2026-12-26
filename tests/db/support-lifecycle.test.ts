import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail, totp } from "./helpers";

/**
 * The whole life of a support session, through the real server code:
 * the teacher creates a one-time code, an admin with two-factor redeems it, every support view passes through
 * requireSupportAccess, and the teacher (or the admin, or the clock) ends it. Each step is checked against the
 * database, never against a mock of it.
 */
const jar = vi.hoisted(() => ({ current: new Map<string, string>() }));
const refreshed = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string, type?: string) => void refreshed.calls.push(`${path} ${type ?? "page"}`) }));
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

type Who = "A" | "B" | "admin1" | "admin2" | "anon";
const jars: Record<Who, Map<string, string>> = { A: new Map(), B: new Map(), admin1: new Map(), admin2: new Map(), anon: new Map() };
const as = (who: Who) => { jar.current = jars[who]; };

function ssrClient(into: Map<string, string>) {
  return createServerClient(SUPA_URL, PUBLISHABLE, {
    cookies: {
      getAll: () => [...into.entries()].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => into.set(name, value)),
    },
  });
}
async function login(email: string, into: Map<string, string>, twoFactor = false) {
  const c = ssrClient(into);
  const { error } = await c.auth.signInWithPassword({ email, password: "Passw0rd!x" });
  if (error) throw error;
  if (twoFactor) {
    const { data: enroll, error: e1 } = await c.auth.mfa.enroll({ factorType: "totp" });
    if (e1) throw e1;
    const { error: e2 } = await c.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: totp(enroll.totp.secret) });
    if (e2) throw e2;
  }
  return c;
}

/** Server actions end with redirect(), which throws. This returns where it went. */
async function redirectOf(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (e) {
    const digest = (e as { digest?: string }).digest;
    if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw e;
  }
}
const form = (entries: [string, string][]) => { const f = new FormData(); entries.forEach(([k, v]) => f.append(k, v)); return f; };

const svc = service();
let a: { id: string }, b: { id: string }, admin1: { id: string }, admin2: { id: string };
let adminClient1: Awaited<ReturnType<typeof login>>;

/** Teacher A asks for a new code with the real action, and returns the code and the new grant id. */
async function newCode(scopes: string[] = ["expenses"], minutes = "30") {
  const { createSupportGrant } = await import("@/app/support/actions");
  as("A");
  const res = await createSupportGrant({}, form([...scopes.map((s) => ["scope", s] as [string, string]), ["minutes", minutes]]));
  expect(res.error).toBeUndefined();
  expect(res.code).toMatch(/^\d{4} \d{4}$/);
  const { data } = await svc.from("support_grants").select("id").eq("teacher_id", a.id).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).single();
  return { code: res.code!, id: data!.id as string };
}
async function redeem(who: Who, code: string) {
  const { redeemSupportCode } = await import("@/app/admin/actions");
  as(who);
  return redirectOf(() => redeemSupportCode(form([["code", code]])));
}
async function gate(who: Who, id: string, scope?: "expenses" | "income" | "accountant") {
  const { requireSupportAccess } = await import("@/lib/support/service");
  as(who);
  return requireSupportAccess(id, scope);
}

beforeAll(async () => {
  const [ea, eb, e1, e2] = [testEmail("sla"), testEmail("slb"), testEmail("slad1"), testEmail("slad2")];
  await allowEmails([ea, eb, e1, e2]);
  a = await signUp(ea);
  b = await signUp(eb);
  admin1 = await signUp(e1);
  admin2 = await signUp(e2);
  await svc.from("user_roles").update({ role: "admin" }).in("user_id", [admin1.id, admin2.id]);
  await login(ea, jars.A);
  await login(eb, jars.B);
  adminClient1 = await login(e1, jars.admin1, true);
  await login(e2, jars.admin2, true);
  await svc.from("leads").insert({ teacher_id: a.id, first_name: "דנה", phone: "0501234567", license: "A2" });
});

afterAll(async () => {
  await deleteUsers([a.id, b.id, admin1.id, admin2.id]);
});

describe("the code", () => {
  it("is eight digits, shown once, and only its hash is stored", async () => {
    const { code, id } = await newCode();
    const digits = code.replace(" ", "");
    const { data } = await svc.from("support_grants").select("*").eq("id", id).single();
    expect(JSON.stringify(data)).not.toContain(digits);
    expect(data!.code_hash).toMatch(/^[0-9a-f]{64}$/);
    const { data: log } = await svc.from("audit_log").select("*").eq("teacher_id", a.id);
    expect(JSON.stringify(log)).not.toContain(digits);
  });

  it("needs at least one area, and an odd duration falls back to 30 minutes", async () => {
    const { createSupportGrant } = await import("@/app/support/actions");
    as("A");
    const none = await createSupportGrant({}, form([["minutes", "30"]]));
    expect(none.error).toBeTruthy();
    expect(none.code).toBeUndefined();
    const { id } = await newCode(["income"], "9999");
    const { data } = await svc.from("support_grants").select("duration_minutes, scopes").eq("id", id).single();
    expect(data!.duration_minutes).toBe(30);
    expect(data!.scopes).toEqual(["income"]);
  });

  it("a new code closes the one before it, and the teacher sees that in the log", async () => {
    const first = await newCode();
    const second = await newCode();
    const { data } = await svc.from("support_grants").select("revoked_at").eq("id", first.id).single();
    expect(data!.revoked_at).not.toBeNull();
    expect(await redeem("admin1", first.code)).toBe("/admin?error=code");
    expect(second.id).not.toBe(first.id);
    const { data: log } = await svc.from("audit_log").select("details").eq("teacher_id", a.id).eq("action", "support.revoked");
    expect(log!.some((r) => (r.details as { reason?: string }).reason === "replaced")).toBe(true);
  });

  it("a signed-out visitor and another teacher cannot create a code for A", async () => {
    const { createSupportGrant } = await import("@/app/support/actions");
    as("anon");
    expect(await redirectOf(() => createSupportGrant({}, form([["scope", "expenses"]])))).toBe("/login");
    const before = (await svc.from("support_grants").select("id").eq("teacher_id", a.id)).data!.length;
    as("B");
    const res = await createSupportGrant({}, form([["scope", "expenses"]]));
    expect(res.code).toBeTruthy();
    expect((await svc.from("support_grants").select("id").eq("teacher_id", a.id)).data!.length).toBe(before);
    expect((await svc.from("support_grants").select("id").eq("teacher_id", b.id)).data).toHaveLength(1);
  });
});

describe("approval: nobody sees anything before the teacher's code is redeemed", () => {
  it("an open code that was not yet redeemed gives support no access", async () => {
    const { id } = await newCode(["expenses"]);
    expect(await gate("admin1", id)).toBeNull();
    expect(await gate("admin1", id, "expenses")).toBeNull();
  });

  it("only an admin with two-factor can redeem; a teacher or a visitor cannot", async () => {
    const { code, id } = await newCode(["expenses"]);
    expect(await redeem("B", code)).toBe("/admin");
    expect(await redeem("anon", code)).toBe("/admin");
    const { data } = await svc.from("support_grants").select("redeemed_at, redeemed_by").eq("id", id).single();
    expect(data!.redeemed_at).toBeNull();
    expect(data!.redeemed_by).toBeNull();
  });

  it("a wrong code gives nothing and leaves a line in the log", async () => {
    const { id } = await newCode(["expenses"]);
    expect(await redeem("admin1", "1234 5678")).toBe("/admin?error=code");
    expect(await redeem("admin1", "abc")).toBe("/admin?error=code");
    expect(await gate("admin1", id)).toBeNull();
    const { data } = await svc.from("audit_log").select("id").eq("actor_id", admin1.id).eq("action", "support.redeem.failed");
    expect(data!.length).toBeGreaterThanOrEqual(2);
  });
});

describe("an open session: read only, inside the approved area, for the one admin who redeemed", () => {
  let grant: { code: string; id: string };

  beforeAll(async () => {
    grant = await newCode(["expenses"], "30");
  });

  it("redeeming opens the support page for exactly this grant", async () => {
    expect(await redeem("admin1", grant.code)).toBe(`/admin/support/${grant.id}`);
  });

  it("support sees the approved area, with the teacher's id, and nothing else", async () => {
    const ok = await gate("admin1", grant.id, "expenses");
    expect(ok).not.toBeNull();
    expect(ok!.teacherId).toBe(a.id);
    expect(ok!.scopes).toEqual(["expenses"]);
    expect(await gate("admin1", grant.id, "income")).toBeNull();
    expect(await gate("admin1", grant.id, "accountant")).toBeNull();
  });

  it("the code works once: the same code does not open a second session", async () => {
    expect(await redeem("admin2", grant.code)).toBe("/admin?error=code");
  });

  it("another admin, a teacher or a visitor cannot use this grant, even knowing its id", async () => {
    expect(await gate("admin2", grant.id, "expenses")).toBeNull();
    expect(await gate("B", grant.id, "expenses")).toBeNull();
    expect(await gate("A", grant.id, "expenses")).toBeNull();
    expect(await gate("anon", grant.id, "expenses")).toBeNull();
  });

  it("a grant id that does not exist, or that is not a uuid, gives nothing", async () => {
    expect(await gate("admin1", "00000000-0000-0000-0000-000000000000", "expenses")).toBeNull();
    expect(await gate("admin1", "not-a-uuid", "expenses")).toBeNull();
  });

  it("even a two-factor admin with an open grant cannot read teacher rows or change the grant directly", async () => {
    const leads = await adminClient1.from("leads").select("id").eq("teacher_id", a.id);
    expect(leads.data ?? []).toEqual([]);
    const grants = await adminClient1.from("support_grants").select("id").eq("id", grant.id);
    expect(grants.data ?? []).toEqual([]);
    await adminClient1.from("support_grants").update({ scopes: ["expenses", "income", "accountant"] }).eq("id", grant.id);
    await adminClient1.from("support_grants").update({ access_expires_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", grant.id);
    const { data } = await svc.from("support_grants").select("scopes, access_expires_at").eq("id", grant.id).single();
    expect(data!.scopes).toEqual(["expenses"]);
    expect(new Date(data!.access_expires_at).getTime() - Date.now()).toBeLessThanOrEqual(30 * 60 * 1000);
    expect((await adminClient1.from("support_grants").insert({ teacher_id: a.id, code_hash: "z".repeat(64), scopes: ["expenses"] })).error).not.toBeNull();
  });

  it("the access ends by itself when the time is up", async () => {
    expect(await gate("admin1", grant.id, "expenses")).not.toBeNull();
    await svc.from("support_grants").update({ access_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", grant.id);
    expect(await gate("admin1", grant.id, "expenses")).toBeNull();
    expect(await gate("admin1", grant.id)).toBeNull();
  });
});

describe("ending a session", () => {
  it("the teacher cancels, and the very next request from support is refused", async () => {
    const { revokeSupportGrant } = await import("@/app/support/actions");
    const g = await newCode(["expenses", "income"]);
    expect(await redeem("admin1", g.code)).toBe(`/admin/support/${g.id}`);
    expect(await gate("admin1", g.id, "income")).not.toBeNull();
    as("A");
    refreshed.calls.length = 0;
    expect(await redirectOf(() => revokeSupportGrant(form([["id", g.id]])))).toBe("/support?revoked=1");
    expect(refreshed.calls).toContain("/ layout"); // the strip that says support is connected is on every page
    expect(await gate("admin1", g.id, "income")).toBeNull();
    expect(await gate("admin1", g.id)).toBeNull();
    const { data } = await svc.from("audit_log").select("details").eq("teacher_id", a.id).eq("action", "support.revoked");
    expect(data!.some((r) => (r.details as { reason?: string; grant_id?: string }).reason === "teacher" && (r.details as { grant_id?: string }).grant_id === g.id)).toBe(true);
  });

  it("another teacher cannot cancel A's session", async () => {
    const { revokeSupportGrant } = await import("@/app/support/actions");
    const g = await newCode(["expenses"]);
    await redeem("admin1", g.code);
    as("B");
    await redirectOf(() => revokeSupportGrant(form([["id", g.id]])));
    expect(await gate("admin1", g.id, "expenses")).not.toBeNull();
    const { data } = await svc.from("support_grants").select("revoked_at").eq("id", g.id).single();
    expect(data!.revoked_at).toBeNull();
  });

  it("the admin ends it early; only the admin who redeemed it can", async () => {
    const { endSupportSession } = await import("@/app/admin/actions");
    const g = await newCode(["expenses"]);
    await redeem("admin1", g.code);
    as("admin2");
    expect(await redirectOf(() => endSupportSession(form([["id", g.id]])))).toBe("/admin?ended=1");
    expect(await gate("admin1", g.id, "expenses")).not.toBeNull();
    as("admin1");
    expect(await redirectOf(() => endSupportSession(form([["id", g.id]])))).toBe("/admin?ended=1");
    expect(await gate("admin1", g.id, "expenses")).toBeNull();
    const { data } = await svc.from("audit_log").select("details").eq("teacher_id", a.id).eq("action", "support.revoked");
    expect(data!.some((r) => (r.details as { reason?: string }).reason === "admin")).toBe(true);
  });

  it("a code that was never redeemed stops working once it expires", async () => {
    const g = await newCode(["expenses"]);
    await svc.from("support_grants").update({ code_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", g.id);
    expect(await redeem("admin1", g.code)).toBe("/admin?error=code");
    expect(await gate("admin1", g.id)).toBeNull();
  });
});

describe("the log the teacher sees", () => {
  it("tells the story, holds no private details, and cannot be rewritten by anyone", async () => {
    const { data: mine } = await ssrClient(jars.A).from("audit_log").select("id, action, details, actor_id").like("action", "support.%");
    const actions = new Set((mine ?? []).map((r) => r.action));
    for (const x of ["support.code.created", "support.redeemed", "support.revoked"]) expect(actions.has(x)).toBe(true);
    const allowed = new Set(["grant_id", "scope", "scopes", "month", "count", "duration_minutes", "reason"]);
    for (const r of mine ?? []) for (const k of Object.keys((r.details ?? {}) as object)) expect(allowed.has(k)).toBe(true);
    expect(JSON.stringify(mine)).not.toMatch(/0501234567|דנה/);

    const theirs = await ssrClient(jars.B).from("audit_log").select("id, details").like("action", "support.%").eq("teacher_id", a.id);
    expect(theirs.data).toEqual([]);

    const ids = (mine ?? []).map((r) => r.id);
    const upd = await svc.from("audit_log").update({ action: "support.nothing" }).in("id", ids);
    const del = await svc.from("audit_log").delete().in("id", ids);
    expect(upd.error).not.toBeNull();
    expect(del.error).not.toBeNull();
    await ssrClient(jars.A).from("audit_log").delete().in("id", ids);
    await adminClient1.from("audit_log").delete().in("id", ids);
    expect((await svc.from("audit_log").select("id").in("id", ids)).data).toHaveLength(ids.length);
  });
});

describe("guessing the code", () => {
  it("after five wrong tries in ten minutes the admin is locked out, even with the right code", async () => {
    const g = await newCode(["expenses"]);
    let last: string | null = null;
    for (let i = 0; i < 6 && last !== "/admin?error=locked"; i++) {
      last = await redeem("admin2", `1111 000${i}`);
      expect(["/admin?error=code", "/admin?error=locked"]).toContain(last);
    }
    expect(last).toBe("/admin?error=locked");
    expect(await redeem("admin2", g.code)).toBe("/admin?error=locked");
    expect(await gate("admin2", g.id)).toBeNull();
    const { data } = await svc.from("support_grants").select("redeemed_at").eq("id", g.id).single();
    expect(data!.redeemed_at).toBeNull();
    // The lock is per admin: another admin is not affected.
    expect(await redeem("admin1", g.code)).toBe(`/admin/support/${g.id}`);
  });
});
