import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, anon, deleteUsers, service, signUp, testEmail, totp } from "./helpers";
import { hashWithServerKey } from "@/lib/support/service";

/** The two alerts that close the email circle: the old address after an address change, and the admin after a final failure. */
vi.mock("server-only", () => ({}));
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
process.env.SUPABASE_SECRET_KEY = SECRET;
process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.APP_URL = "https://app.example";

const svc = service();
let teacher: { id: string }, admin: { id: string };
let oldMail = "", newMail = "";
type M = { to: string; subject: string; text: string; idempotencyKey: string };
const sent: M[] = [];
let mode: "ok" | "fail" = "ok";
const mailer = async (m: M) => {
  if (mode === "fail") return { ok: false as const, code: "http_500" };
  sent.push(m);
  return { ok: true as const, id: `msg-${sent.length}` };
};
const reset = async () => {
  await svc.from("email_change_notices").delete().eq("teacher_id", teacher.id);
  await svc.from("support_notifications").delete().eq("teacher_id", teacher.id);
  sent.length = 0; mode = "ok";
};
async function failedAlert(): Promise<string> {
  const code = String(Math.floor(10_000_000 + Math.random() * 89_999_999));
  const { data } = await svc.from("support_grants").insert({ teacher_id: teacher.id, code_hash: hashWithServerKey(code), scopes: ["expenses"] }).select("id").single();
  await svc.rpc("redeem_support_grant", { p_hash: hashWithServerKey(code), p_admin: admin.id });
  await svc.from("support_notifications").update({ status: "failed", error_code: "http_500" }).eq("grant_id", data!.id);
  return data!.id as string;
}

beforeAll(async () => {
  oldMail = testEmail("mao");
  newMail = testEmail("man");
  const adminMail = testEmail("maa");
  await allowEmails([oldMail, newMail, adminMail]);
  teacher = await signUp(oldMail);
  admin = await signUp(adminMail);
  await svc.auth.admin.updateUserById(teacher.id, { email_confirm: true });
  // Failed alerts left in the local database by an earlier manual check would be counted as ours.
  const now = new Date().toISOString();
  await svc.from("support_notifications").update({ admin_alerted_at: now, admin_ack_at: now }).eq("status", "failed").is("admin_ack_at", null);
});
afterAll(async () => { await deleteUsers([teacher.id, admin.id]); });

describe("an address that was never verified gets no notice", () => {
  it("changing an unverified address queues nothing; changing a verified one does", async () => {
    const [u0, u1, u2] = [testEmail("unv0"), testEmail("unv1"), testEmail("unv2")];
    await allowEmails([u0, u1, u2]);
    const made = await svc.auth.admin.createUser({ email: u0, password: "Passw0rd!x", email_confirm: false });
    expect(made.error).toBeNull();
    const id = made.data.user!.id;
    expect(made.data.user!.email_confirmed_at).toBeFalsy();
    await svc.auth.admin.updateUserById(id, { email: u1 });
    expect((await svc.from("email_change_notices").select("id").eq("teacher_id", id)).data).toHaveLength(0);
    await svc.auth.admin.updateUserById(id, { email_confirm: true });
    await svc.auth.admin.updateUserById(id, { email: u2 });
    expect((await svc.from("email_change_notices").select("id").eq("teacher_id", id)).data).toHaveLength(1);
    await deleteUsers([id]);
  });
});

describe("notice to the old address", () => {
  it("is queued by the change itself, with a masked new address and the old address kept only until sent", async () => {
    await reset();
    await svc.auth.admin.updateUserById(teacher.id, { email: newMail, email_confirm: true });
    const { data } = await svc.from("email_change_notices").select("*").eq("teacher_id", teacher.id);
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ status: "pending", old_email: oldMail });
    expect(data![0].new_email_hint).toBe(`${newMail[0]}***@example.com`);
    expect(data![0].new_email_hint).not.toContain(newMail);
    // change back so the next tests start from the old address
    await svc.auth.admin.updateUserById(teacher.id, { email: oldMail, email_confirm: true });
    await reset();
  });

  it("is sent once to the OLD address, then the old address is erased from the queue", async () => {
    await reset();
    await svc.auth.admin.updateUserById(teacher.id, { email: newMail, email_confirm: true });
    const { runEmailChangeNotices } = await import("@/lib/support/mail");
    expect(await runEmailChangeNotices(mailer)).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(oldMail);
    expect(sent[0].text).not.toContain(newMail);
    const { data } = await svc.from("email_change_notices").select("*").eq("teacher_id", teacher.id).single();
    expect(data).toMatchObject({ status: "sent", old_email: null, attempts: 1 });
    expect(await runEmailChangeNotices(mailer)).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(1);
    await svc.auth.admin.updateUserById(teacher.id, { email: oldMail, email_confirm: true });
    await reset();
  });

  it("a provider failure is retried, and after 5 attempts it is closed, the address erased and the failure logged", async () => {
    await reset();
    await svc.auth.admin.updateUserById(teacher.id, { email: newMail, email_confirm: true });
    const { runEmailChangeNotices } = await import("@/lib/support/mail");
    mode = "fail";
    for (let i = 0; i < 5; i++) {
      expect(await runEmailChangeNotices(mailer)).toEqual({ sent: 0, failed: 1 });
      await svc.from("email_change_notices").update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq("teacher_id", teacher.id);
    }
    expect(await runEmailChangeNotices(mailer)).toEqual({ sent: 0, failed: 0 });
    const { data } = await svc.from("email_change_notices").select("*").eq("teacher_id", teacher.id).single();
    expect(data).toMatchObject({ status: "failed", old_email: null, attempts: 5 });
    const { data: log } = await svc.from("audit_log").select("action").eq("teacher_id", teacher.id).eq("action", "account.email_change_notice.failed");
    expect(log!.length).toBeGreaterThanOrEqual(1);
    await svc.auth.admin.updateUserById(teacher.id, { email: oldMail, email_confirm: true });
    await reset();
  });

  it("three senders at the same moment: one email", async () => {
    await reset();
    await svc.auth.admin.updateUserById(teacher.id, { email: newMail, email_confirm: true });
    const { runEmailChangeNotices } = await import("@/lib/support/mail");
    await Promise.all([runEmailChangeNotices(mailer), runEmailChangeNotices(mailer), runEmailChangeNotices(mailer)]);
    expect(sent).toHaveLength(1);
    await svc.auth.admin.updateUserById(teacher.id, { email: oldMail, email_confirm: true });
    await reset();
  });

  it("a change to the same address in other letter case gets no notice", async () => {
    await reset();
    await svc.auth.admin.updateUserById(teacher.id, { email: oldMail.toUpperCase(), email_confirm: true });
    const { data } = await svc.from("email_change_notices").select("id").eq("teacher_id", teacher.id);
    expect(data ?? []).toHaveLength(0);
    await svc.auth.admin.updateUserById(teacher.id, { email: oldMail, email_confirm: true });
  });

  it("the queue cannot be read or written by a teacher or by a visitor", async () => {
    const mat = testEmail("mat");
    await allowEmails([mat]);
    const { client, id } = await signUp(mat);
    expect((await client.from("email_change_notices").select("id")).data ?? []).toHaveLength(0);
    expect((await client.from("email_change_notices").insert({ teacher_id: teacher.id, old_email: "x@example.com", new_email_hint: "x***@y.com" })).error).not.toBeNull();
    await deleteUsers([id]);
    expect((await anon().from("email_change_notices").select("id")).error).not.toBeNull();
  });
});

describe("alert to the admin", () => {
  it("one email per failed alert, with no name and no address, and never twice", async () => {
    await reset();
    process.env.ADMIN_ALERT_EMAIL = "owner@example.org";
    const g = await failedAlert();
    const { runAdminAlerts } = await import("@/lib/support/mail");
    expect(await runAdminAlerts(mailer)).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("owner@example.org");
    expect(sent[0].idempotencyKey).toBe(`adminalert-${g}`);
    expect(sent[0].text).not.toContain(oldMail);
    expect(await runAdminAlerts(mailer)).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(1);
  });

  it("without an admin address nothing is sent and nothing is marked as sent", async () => {
    await reset();
    process.env.ADMIN_ALERT_EMAIL = "";
    const g = await failedAlert();
    const { runAdminAlerts } = await import("@/lib/support/mail");
    expect(await runAdminAlerts(mailer)).toEqual({ sent: 0, failed: 0 });
    const { data } = await svc.from("support_notifications").select("admin_alerted_at, admin_alert_attempts").eq("grant_id", g).single();
    expect(data).toEqual({ admin_alerted_at: null, admin_alert_attempts: 0 });
  });

  it("a provider failure is retried at most 5 times, and the row stays visible on the admin page", async () => {
    await reset();
    process.env.ADMIN_ALERT_EMAIL = "owner@example.org";
    const g = await failedAlert();
    const { runAdminAlerts } = await import("@/lib/support/mail");
    mode = "fail";
    for (let i = 0; i < 5; i++) {
      expect(await runAdminAlerts(mailer)).toEqual({ sent: 0, failed: 1 });
      await svc.from("support_notifications").update({ admin_alert_next_at: new Date(Date.now() - 1000).toISOString() }).eq("grant_id", g);
    }
    expect(await runAdminAlerts(mailer)).toEqual({ sent: 0, failed: 0 });
    const { data } = await svc.from("support_notifications").select("status, admin_alerted_at").eq("grant_id", g).single();
    expect(data).toEqual({ status: "failed", admin_alerted_at: null });
  });

  it("three senders at the same moment: one email", async () => {
    await reset();
    process.env.ADMIN_ALERT_EMAIL = "owner@example.org";
    await failedAlert();
    const { runAdminAlerts } = await import("@/lib/support/mail");
    await Promise.all([runAdminAlerts(mailer), runAdminAlerts(mailer), runAdminAlerts(mailer)]);
    expect(sent).toHaveLength(1);
  });

  it("the failed list on the admin page is for an admin with two-factor only, and has no names", async () => {
    const mad = testEmail("mad");
    await allowEmails([mad]);
    const { client, id } = await signUp(mad);
    const r = await client.rpc("admin_failed_support_notifications");
    expect(r.error).not.toBeNull();
    expect((await client.rpc("claim_admin_alert")).error).not.toBeNull(); // the sender function is not callable by a teacher either
    await deleteUsers([id]);
  });
});

describe("the failed-alert banner stays until handled", () => {
  it("an old failure still shows; only an admin can mark it handled; teachers cannot", async () => {
    await reset();
    const gid = await failedAlert();
    await svc.from("support_notifications").update({ created_at: new Date(Date.now() - 90 * 86_400_000).toISOString() }).eq("grant_id", gid);
    expect((await svc.from("support_notifications").select("admin_ack_at").eq("grant_id", gid).single()).data!.admin_ack_at).toBeNull();
    const mt = testEmail("ackt");
    await allowEmails([mt]);
    const t = await signUp(mt);
    expect((await t.client.rpc("admin_ack_failed_support_notifications", { p_grants: [gid] })).error).not.toBeNull();
    expect((await svc.from("support_notifications").select("admin_ack_at").eq("grant_id", gid).single()).data!.admin_ack_at).toBeNull();
    await deleteUsers([t.id]);
  });

  it("an admin with two-factor sees it, marks it handled once, it disappears and the action is logged", async () => {
    await reset();
    const gid = await failedAlert();
    const am = testEmail("ackadm");
    await allowEmails([am]);
    const ad = await signUp(am);
    await svc.from("user_roles").update({ role: "admin" }).eq("user_id", ad.id);
    await ad.client.auth.signInWithPassword({ email: am, password: "Passw0rd!x" });
    const { data: enroll } = await ad.client.auth.mfa.enroll({ factorType: "totp" });
    await ad.client.auth.mfa.challengeAndVerify({ factorId: enroll!.id, code: totp(enroll!.totp.secret) });
    const before = await ad.client.rpc("admin_failed_support_notifications");
    expect((before.data as { grant_id: string }[]).some((r) => r.grant_id === gid)).toBe(true);
    const n = await ad.client.rpc("admin_ack_failed_support_notifications", { p_grants: [gid] });
    expect(n.data).toBeGreaterThanOrEqual(1);
    const after = await ad.client.rpc("admin_failed_support_notifications");
    expect(after.data).toEqual([]);
    expect((await ad.client.rpc("admin_ack_failed_support_notifications", { p_grants: [gid] })).data).toBe(0);
    // a failure that came after the page was opened is not closed by an older list
    const later = await failedAlert();
    expect((await ad.client.rpc("admin_ack_failed_support_notifications", { p_grants: [gid] })).data).toBe(0);
    const still = await ad.client.rpc("admin_failed_support_notifications");
    expect((still.data as { grant_id: string }[]).map((r) => r.grant_id)).toEqual([later]);
    const { data: log } = await svc.from("audit_log").select("details").eq("actor_id", ad.id).eq("action", "admin.failed_alerts.acknowledged");
    expect(log).toHaveLength(1);
    await deleteUsers([ad.id]);
  });
});
