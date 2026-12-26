import "server-only";
import { createHash } from "node:crypto";
import { splitZip } from "./zip";

export type SendResult = { ok: true } | { ok: false; reason: "not_configured" | "too_large" | "in_progress" | "provider_error" };

export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

/**
 * Emails the package to the accountant through Resend. The recipient is read
 * from the teacher's own profile by the caller, never from a request. The
 * message holds no document content: only the teacher's name and the period.
 * A package over `maxBytes` goes in several emails, each with a zip that opens alone.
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
  const split = splitZip(args.zip, args.maxBytes);
  if (!split) return { ok: false, reason: "too_large" };
  // The same package to the same address is mailed once, even if the button was tapped twice or an answer got lost.
  // Each email of a large package has its own key, so trying again after a fault sends only what is missing.
  const key = `package-${args.packageId}-${createHash("sha256").update(args.to.toLowerCase()).digest("hex").slice(0, 16)}`;
  for (let i = 0; i < split.count; i++) {
    const many = split.count > 1, which = `חלק ${i + 1} מתוך ${split.count}`;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": many ? `${key}-${i + 1}of${split.count}` : key },
      body: JSON.stringify({
        from: process.env.MAIL_FROM,
        to: [args.to],
        subject: `מסמכים לתקופה ${args.periodText}: ${args.teacherName}${many ? ` (${which})` : ""}`,
        text: `שלום,\n\nמצורפת חבילה של ${args.teacherName} לתקופה ${args.periodText}: גיליון אקסל מסכם ותיקיות עם המסמכים.\n${many ? `החבילה גדולה ולכן נשלחה ב-${split.count} מיילים. זה ${which}, וגיליון הסיכום נמצא בחלק 1. כדי שהכול יהיה יחד, פותחים את כל החלקים לאותה תיקייה.\n` : ""}החבילה נשלחה באישור המורה.\n`,
        attachments: [{ filename: many ? args.fileName.replace(/\.zip$/, ` ${which}.zip`) : args.fileName, content: Buffer.from(split.part(i)).toString("base64") }],
      }),
      signal: AbortSignal.timeout(50_000),
    }).catch(() => null);
    if (!res?.ok) return { ok: false, reason: res?.status === 409 ? "in_progress" : "provider_error" };
  }
  return { ok: true };
}
