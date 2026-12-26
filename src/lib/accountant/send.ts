import "server-only";
import { createHash } from "node:crypto";

export type SendResult = { ok: true } | { ok: false; reason: "not_configured" | "too_large" | "in_progress" | "provider_error" };

export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

/**
 * Emails the package to the accountant through Resend. The recipient is read
 * from the teacher's own profile by the caller, never from a request. The
 * message holds no document content: only the teacher's name and the period.
 */
export async function sendPackageEmail(args: {
  packageId: string;
  to: string;
  teacherName: string;
  periodText: string;
  fileName: string;
  zip: Uint8Array;
  maxBytes: number;
}): Promise<SendResult> {
  if (!mailConfigured()) return { ok: false, reason: "not_configured" };
  if (args.zip.length > args.maxBytes) return { ok: false, reason: "too_large" };
  // The same package to the same address is mailed once, even if the button was tapped twice or an answer got lost.
  const key = `package-${args.packageId}-${createHash("sha256").update(args.to.toLowerCase()).digest("hex").slice(0, 16)}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({
      from: process.env.MAIL_FROM,
      to: [args.to],
      subject: `מסמכים לתקופה ${args.periodText}: ${args.teacherName}`,
      text: `שלום,\n\nמצורפת חבילה של ${args.teacherName} לתקופה ${args.periodText}: גיליון אקסל מסכם ותיקיות עם המסמכים.\nהחבילה נשלחה באישור המורה.\n`,
      attachments: [{ filename: args.fileName, content: Buffer.from(args.zip).toString("base64") }],
    }),
    signal: AbortSignal.timeout(50_000),
  }).catch(() => null);
  if (res?.ok) return { ok: true };
  return { ok: false, reason: res?.status === 409 ? "in_progress" : "provider_error" };
}
