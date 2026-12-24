import "server-only";
import { logEvent } from "@/lib/log";
import { createServiceClient } from "@/lib/supabase/server";
import { SCOPE_HE, type Scope } from "./grant";

export type Mail = { to: string; subject: string; text: string; idempotencyKey: string };
export type Mailer = (m: Mail) => Promise<{ ok: true; id: string } | { ok: false; code: string }>;

const fmt = (iso: string) => new Date(iso).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" });

/**
 * The text of the alert. It holds the time, the approved areas and a link to the access log, nothing else:
 * no code, no student details, no attachments, and no one-click cancel link (a link that cancels is also a tool for anyone who breaks into the mailbox).
 */
export function supportEmail(args: { scopes: string[]; redeemedAt: string; expiresAt: string; appUrl: string }): { subject: string; text: string } {
  const areas = args.scopes.map((s) => SCOPE_HE[s as Scope] ?? "").filter(Boolean).join(", ");
  return {
    subject: "נכנסה תמיכה לחשבון שלך",
    text:
      `שלום,\n\nהתמיכה נכנסה לחשבון שלך באפליקציה.\n` +
      `מתי: ${fmt(args.redeemedAt)}\n` +
      `הגישה פגה ב: ${fmt(args.expiresAt)}\n` +
      `תחומים שאישרת: ${areas}\n\n` +
      `אם אתה לא אישרת את זה, היכנס לאפליקציה ובטל את הגישה מיד. יומן הגישה: ${args.appUrl}/support\n`,
  };
}

export const resendMailer: Mailer = async (m) => {
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) return { ok: false, code: "not_configured" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": m.idempotencyKey },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text }),
  });
  if (!res.ok) return { ok: false, code: `http_${res.status}` };
  const j = (await res.json().catch(() => ({}))) as { id?: string };
  return { ok: true, id: String(j.id ?? "") };
};

/** Sends the waiting alerts. Safe to call often and from several places: each one is taken by one caller at a time. */
export async function runSupportMails(mailer: Mailer = resendMailer, max = 10): Promise<{ sent: number; failed: number }> {
  const svc = createServiceClient();
  let sent = 0, failed = 0;
  for (let i = 0; i < max; i++) {
    const { data } = await svc.rpc("claim_support_notification");
    const n = Array.isArray(data) ? data[0] : null;
    if (!n) break;
    const fail = async (code: string, final = false) => {
      await svc.from("support_notifications").update({ error_code: code, ...(final ? { status: "failed" } : {}) }).eq("grant_id", n.grant_id);
      if (final) await svc.from("audit_log").insert({ actor_id: null, teacher_id: n.teacher_id, action: "support.notify.failed", details: { grant_id: n.grant_id } });
      failed++;
      logEvent({ event: "support.mail.failed", code });
    };
    // The address comes from the teacher's own account, and only if it was verified. Never from a request.
    const { data: u } = await svc.auth.admin.getUserById(n.teacher_id);
    if (!u?.user?.email || !u.user.email_confirmed_at) { await fail("no_verified_email", true); continue; }
    const body = supportEmail({ scopes: n.scopes, redeemedAt: n.redeemed_at, expiresAt: n.access_expires_at, appUrl: process.env.APP_URL ?? "" });
    const r = await mailer({ to: u.user.email, ...body, idempotencyKey: `support-${n.grant_id}` });
    if (!r.ok) { await fail(r.code.slice(0, 60)); continue; }
    await svc.from("support_notifications").update({ status: "sent", sent_at: new Date().toISOString(), provider_message_id: r.id.slice(0, 120), error_code: null }).eq("grant_id", n.grant_id);
    sent++;
    logEvent({ event: "support.mail.sent", status: "ok" });
  }
  return { sent, failed };
}
