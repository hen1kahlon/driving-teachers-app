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
      `אם לא אישרת את זה, צריך להיכנס לאפליקציה ולבטל את הגישה מיד. יומן הגישה: ${args.appUrl}/support\n`,
  };
}

export const resendMailer: Mailer = async (m) => {
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) return { ok: false, code: "not_configured" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": m.idempotencyKey },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null); // no answer is a failure of this mail only: the others still go out, and this one is tried again
  if (!res) return { ok: false, code: "network" };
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

const fmtNow = fmt;

/** The notice to the OLD address. It names the time and a masked version of the new address, never the full one, and has no link that acts on the account. */
export function emailChangeEmail(args: { changedAt: string; newHint: string; appUrl: string }): { subject: string; text: string } {
  return {
    subject: "כתובת האימייל של החשבון שלך שונתה",
    text:
      `שלום,\n\nכתובת האימייל של החשבון שלך באפליקציה שונתה.\n` +
      `מתי: ${fmtNow(args.changedAt)}\n` +
      `הכתובת החדשה: ${args.newHint}\n\n` +
      `אם שינית את הכתובת, אין צורך לעשות דבר. אם לא, צריך לפנות מיד לתמיכה דרך האתר: ${args.appUrl}/support\n`,
  };
}

/** Sends the notices to old addresses. The old address is erased from the queue as soon as the notice is sent. */
export async function runEmailChangeNotices(mailer: Mailer = resendMailer, max = 10): Promise<{ sent: number; failed: number }> {
  const svc = createServiceClient();
  let sent = 0, failed = 0;
  for (let i = 0; i < max; i++) {
    const { data } = await svc.rpc("claim_email_change_notice");
    const n = Array.isArray(data) ? data[0] : null;
    if (!n) break;
    const body = emailChangeEmail({ changedAt: n.changed_at, newHint: n.new_email_hint, appUrl: process.env.APP_URL ?? "" });
    const r = n.old_email ? await mailer({ to: n.old_email, ...body, idempotencyKey: `emailchange-${n.id}` }) : { ok: false as const, code: "no_address" };
    if (!r.ok) {
      await svc.from("email_change_notices").update({ error_code: r.code.slice(0, 60) }).eq("id", n.id);
      failed++;
      logEvent({ event: "account.emailchange.failed", code: r.code });
      continue;
    }
    await svc.from("email_change_notices").update({ status: "sent", old_email: null, sent_at: new Date().toISOString(), provider_message_id: r.id.slice(0, 120), error_code: null }).eq("id", n.id);
    sent++;
    logEvent({ event: "account.emailchange.sent", status: "ok" });
  }
  return { sent, failed };
}

/** What the admin gets when a teacher alert failed for good: counts and times only, no names, no addresses. */
export function adminAlertEmail(args: { failedSince: string; errorCode: string | null; appUrl: string }): { subject: string; text: string } {
  return {
    subject: "התראת תמיכה למורה לא נשלחה",
    text:
      `התראה על כניסת תמיכה לא הגיעה למורה אחרי כמה ניסיונות.\n` +
      `מאז: ${fmtNow(args.failedSince)}\n` +
      `קוד שגיאה: ${args.errorCode ?? "לא ידוע"}\n\n` +
      `פרטים בעמוד הניהול: ${args.appUrl}/admin\n`,
  };
}

/** Tells the admin address once per failed alert. Does nothing when no admin address is configured: the banner on the admin page still shows it. */
export async function runAdminAlerts(mailer: Mailer = resendMailer, max = 5): Promise<{ sent: number; failed: number }> {
  const to = (process.env.ADMIN_ALERT_EMAIL ?? "").trim();
  if (!to) return { sent: 0, failed: 0 };
  const svc = createServiceClient();
  let sent = 0, failed = 0;
  for (let i = 0; i < max; i++) {
    const { data } = await svc.rpc("claim_admin_alert");
    const n = Array.isArray(data) ? data[0] : null;
    if (!n) break;
    const body = adminAlertEmail({ failedSince: n.failed_since, errorCode: n.error_code, appUrl: process.env.APP_URL ?? "" });
    const r = await mailer({ to, ...body, idempotencyKey: `adminalert-${n.grant_id}` });
    if (!r.ok) { failed++; logEvent({ event: "support.adminalert.failed", code: r.code }); continue; }
    await svc.from("support_notifications").update({ admin_alerted_at: new Date().toISOString() }).eq("grant_id", n.grant_id);
    sent++;
    logEvent({ event: "support.adminalert.sent", status: "ok" });
  }
  return { sent, failed };
}
