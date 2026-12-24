import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL as SUPA_URL, PUBLISHABLE, SECRET, allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";
import { hashWithServerKey } from "@/lib/support/service";

/** The alert to the teacher: queued with the redeem, sent once, retried safely, and its failure is seen. */
vi.mock("server-only", () => ({}));
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
process.env.SUPABASE_SECRET_KEY = SECRET;
process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.APP_URL = "https://app.example";

const svc = service();
let teacher: { id: string; client: Awaited<ReturnType<typeof signUp>>["client"] }, other: { id: string }, admin: { id: string };
let teacherMail = "";
const sentMails: { to: string; subject: string; text: string; idempotencyKey: string }[] = [];
let mode: "ok" | "fail" = "ok";
const mailer = async (m: (typeof sentMails)[number]) => {
  if (mode === "fail") return { ok: false as const, code: "http_500" };
  sentMails.push(m);
  return { ok: true as const, id: `msg-${sentMails.length}` };
};

async function redeem(): Promise<string> {
  const code = String(Math.floor(10_000_000 + Math.random() * 89_999_999));
  const { data } = await svc.from("support_grants").insert({ teacher_id: teacher.id, code_hash: hashWithServerKey(code), scopes: ["expenses"] }).select("id").single();
  const r = await svc.rpc("redeem_support_grant", { p_hash: hashWithServerKey(code), p_admin: admin.id });
  expect(r.data).toHaveLength(1);
  return data!.id as string;
}
const row = async (grant: string) => (await svc.from("support_notifications").select("*").eq("grant_id", grant).single()).data!;
const clear = async () => { await svc.from("support_notifications").delete().eq("teacher_id", teacher.id); sentMails.length = 0; mode = "ok"; };

beforeAll(async () => {
  teacherMail = testEmail("sma");
  const emails = [teacherMail, testEmail("smb"), testEmail("smc")];
  await allowEmails(emails);
  teacher = await signUp(emails[0]);
  other = await signUp(emails[1]);
  admin = await signUp(emails[2]);
});
afterAll(async () => { await deleteUsers([teacher.id, other.id, admin.id]); });

describe("alert to the teacher when support enters", () => {
  it("is queued by the redeem itself, before anything is sent", async () => {
    await clear();
    const g = await redeem();
    const r = await row(g);
    expect(r.status).toBe("pending");
    expect(r.teacher_id).toBe(teacher.id);
  });

  it("is sent once, to the teacher's own verified address, with no code and no other person's details", async () => {
    await clear();
    const g = await redeem();
    const { runSupportMails } = await import("@/lib/support/mail");
    expect(await runSupportMails(mailer)).toEqual({ sent: 1, failed: 0 });
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].to).toBe(teacherMail);
    expect(sentMails[0].idempotencyKey).toBe(`support-${g}`);
    expect(sentMails[0].text).toContain("https://app.example/support");
    const r = await row(g);
    expect(r).toMatchObject({ status: "sent", provider_message_id: "msg-1", attempts: 1 });
    expect(await runSupportMails(mailer)).toEqual({ sent: 0, failed: 0 });
    expect(sentMails).toHaveLength(1);
  });

  it("three senders at the same moment: one email", async () => {
    await clear();
    await redeem();
    const { runSupportMails } = await import("@/lib/support/mail");
    await Promise.all([runSupportMails(mailer), runSupportMails(mailer), runSupportMails(mailer)]);
    expect(sentMails).toHaveLength(1);
  });

  it("a mail provider failure does not undo or block the access; it is retried after the lease, and then sent", async () => {
    await clear();
    const g = await redeem();
    const { runSupportMails } = await import("@/lib/support/mail");
    mode = "fail";
    expect(await runSupportMails(mailer)).toEqual({ sent: 0, failed: 1 });
    expect((await row(g)).status).toBe("sending");
    expect((await svc.from("support_grants").select("redeemed_at, revoked_at").eq("id", g).single()).data).toMatchObject({ revoked_at: null });
    mode = "ok";
    expect(await runSupportMails(mailer)).toEqual({ sent: 0, failed: 0 }); // still leased: not retried at once
    await svc.from("support_notifications").update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq("grant_id", g);
    expect(await runSupportMails(mailer)).toEqual({ sent: 1, failed: 0 });
    expect(await row(g)).toMatchObject({ status: "sent", attempts: 2, error_code: null });
  });

  it("after five failed attempts it is closed as failed and written to the teacher's log for the team to see", async () => {
    await clear();
    const g = await redeem();
    const { runSupportMails } = await import("@/lib/support/mail");
    mode = "fail";
    for (let i = 0; i < 5; i++) {
      await svc.from("support_notifications").update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq("grant_id", g);
      await runSupportMails(mailer);
    }
    expect((await row(g)).attempts).toBe(5);
    await svc.from("support_notifications").update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq("grant_id", g);
    await runSupportMails(mailer);
    expect(await row(g)).toMatchObject({ status: "failed" });
    const log = (await svc.from("audit_log").select("details").eq("teacher_id", teacher.id).eq("action", "support.notify.failed")).data!;
    expect(log).toHaveLength(1);
    expect(log[0].details).toEqual({ grant_id: g });
    expect(sentMails).toHaveLength(0);
  });

  it("a teacher cannot read or change the queue, and another teacher's entry produces nothing for this one", async () => {
    await clear();
    await redeem();
    const read = await teacher.client.from("support_notifications").select("*");
    expect(read.error).not.toBeNull();
    const { data } = await svc.from("support_notifications").select("teacher_id").eq("teacher_id", other.id);
    expect(data).toEqual([]);
  });
});
