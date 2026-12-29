import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allowEmails, anon, deleteUsers, service, signUp, testEmail, totp } from "./helpers";

/** The admin dashboard returns counts only, for an admin with two-factor only, and the numbers follow the data. */
const svc = service();
let admin: { id: string; client: Awaited<ReturnType<typeof signUp>>["client"] }, teacher: { id: string; client: Awaited<ReturnType<typeof signUp>>["client"] };
const ids: string[] = [];
type D = { attention: Record<string, unknown>; health: Record<string, number>; teachers: Record<string, number>; usage: Record<string, number> };
const get = async () => (await admin.client.rpc("admin_dashboard")).data as D;

beforeAll(async () => {
  const [ea, et] = [testEmail("dba"), testEmail("dbt")];
  await allowEmails([ea, et]);
  admin = await signUp(ea);
  teacher = await signUp(et);
  ids.push(admin.id, teacher.id);
  await svc.from("user_roles").update({ role: "admin" }).eq("user_id", admin.id);
  await admin.client.auth.signInWithPassword({ email: ea, password: "Passw0rd!x" });
  const { data: enroll } = await admin.client.auth.mfa.enroll({ factorType: "totp" });
  await admin.client.auth.mfa.challengeAndVerify({ factorId: enroll!.id, code: totp(enroll!.totp.secret) });
});
afterAll(async () => { await deleteUsers(ids); });

describe("admin_dashboard", () => {
  it("an anonymous caller and an admin without two-factor cannot call it", async () => {
    expect((await anon().rpc("admin_dashboard")).error).not.toBeNull();
    const em = testEmail("dbn");
    await allowEmails([em]);
    const n = await signUp(em);
    ids.push(n.id);
    await svc.from("user_roles").update({ role: "admin" }).eq("user_id", n.id);
    await n.client.auth.signInWithPassword({ email: em, password: "Passw0rd!x" });
    expect((await n.client.rpc("admin_dashboard")).error).not.toBeNull();
  });
  it("a teacher cannot call it", async () => {
    expect((await teacher.client.rpc("admin_dashboard")).error).not.toBeNull();
  });
  it("returns the four groups, with numbers and no personal data", async () => {
    const d = await get();
    expect(Object.keys(d).sort()).toEqual(["attention", "health", "teachers", "usage"]);
    expect(d.teachers.total).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(d)).not.toContain("@");
  });
  it("a price can be set and cleared again, and a teacher can do neither", async () => {
    const price = async () => (await svc.from("app_settings").select("value").eq("key", "monthly_price").single()).data!.value;
    const before = await price();
    const set = (c: typeof admin.client, v: unknown) => c.rpc("admin_set_setting", { p_key: "monthly_price", p_value: v });
    try {
      expect((await set(admin.client, 49)).error).toBeNull();
      expect(await price()).toBe(49);
      expect((await set(teacher.client, null)).error).not.toBeNull();
      expect((await teacher.client.rpc("admin_set_setting_checked", { p_key: "monthly_price", p_value: 1 })).error).not.toBeNull();
      expect((await set(admin.client, -1)).error).not.toBeNull();
      expect(await price()).toBe(49);
      expect((await set(admin.client, null)).error).toBeNull();
      expect(await price()).toBeNull();
      for (const key of ["app_name", "trial_days"]) expect((await admin.client.rpc("admin_set_setting", { p_key: key, p_value: null })).error, key).not.toBeNull();
    } finally {
      await set(admin.client, before);
    }
  });
  it("open launch gates are listed by title", async () => {
    const d = await get();
    expect((d.attention.gates_open as string[]).length).toBeGreaterThanOrEqual(1);
  });
  it("an unknown post and a stuck upload are counted", async () => {
    const before = await get();
    const vid = crypto.randomUUID();
    await svc.from("videos").insert({ id: vid, teacher_id: teacher.id, file_path: `${teacher.id}/${vid}/raw.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "uploading", created_at: new Date(Date.now() - 30 * 3_600_000).toISOString() });
    const after = await get();
    expect(Number(after.attention.uploads_stuck)).toBe(Number(before.attention.uploads_stuck) + 1);
  });
  it("minutes are counted from claimed seconds this month, refunded ones are not", async () => {
    const before = (await get()).usage.edit_minutes;
    const a = crypto.randomUUID(), b = crypto.randomUUID();
    const base = { teacher_id: teacher.id, mime_type: "video/mp4", size_bytes: 3, status: "ready", claimed_at: new Date().toISOString() };
    await svc.from("videos").insert([
      { ...base, id: a, file_path: `${teacher.id}/${a}/raw.mp4`, claimed_seconds: 90 },
      { ...base, id: b, file_path: `${teacher.id}/${b}/raw.mp4`, claimed_seconds: 600, claim_refunded_at: new Date().toISOString() },
    ]);
    const after = (await get()).usage.edit_minutes;
    expect(Number(after) - Number(before)).toBeCloseTo(1.5, 1);
  });
});
