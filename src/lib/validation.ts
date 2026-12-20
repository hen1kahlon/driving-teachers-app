import { z } from "zod";

/** Israeli ID / company number check digit (same algorithm for ת.ז and ח.פ). */
export function isValidIsraeliId(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 5 || digits.length > 9) return false;
  const id = digits.padStart(9, "0");
  if (/^0+$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let n = Number(id[i]) * ((i % 2) + 1);
    if (n > 9) n -= 9;
    sum += n;
  }
  return sum % 10 === 0;
}

export function normalizeIsraeliId(raw: string): string {
  return raw.replace(/\D/g, "").padStart(9, "0");
}

/** Accepts 050-1234567, +972 50 123 4567, 03-1234567. Returns 0501234567 / 031234567, or null. */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("+972")) d = "0" + d.slice(4);
  else if (d.startsWith("972")) d = "0" + d.slice(3);
  d = d.replace(/\D/g, "");
  if (/^05\d{8}$/.test(d)) return d;
  if (/^0[2-9]\d{7}$/.test(d)) return d;
  if (/^07\d{8}$/.test(d)) return d;
  return null;
}

export const SOFTWARE_OPTIONS = [
  { value: "adi_mobile", label: "עדי מובייל" },
  { value: "alpha_drive", label: "אלפא דרייב" },
  { value: "other", label: "אחר" },
  { value: "none", label: "בלי תוכנה" },
] as const;

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const profileSchema = z
  .object({
    fullName: z.string().trim().min(2, "צריך שם מלא").max(80, "השם ארוך מדי"),
    phone: z
      .string()
      .transform((v, ctx) => {
        const n = normalizePhone(v);
        if (!n) {
          ctx.addIssue({ code: "custom", message: "מספר טלפון לא תקין" });
          return z.NEVER;
        }
        return n;
      }),
    nationalId: z
      .string()
      .refine(isValidIsraeliId, "מספר ת.ז או ח.פ לא תקין")
      .transform(normalizeIsraeliId),
    schoolId: z.preprocess(emptyToUndefined, z.uuid("צריך לבחור בית ספר").optional()),
    software: z.enum(["adi_mobile", "alpha_drive", "other", "none"], { message: "צריך לבחור תוכנה" }),
    softwareOther: z.preprocess(emptyToUndefined, z.string().trim().max(60).optional()),
    accountantName: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
    accountantEmail: z.preprocess(emptyToUndefined, z.email("כתובת מייל לא תקינה").optional()),
    reportPeriodMonths: z.coerce.number().int().min(1, "בין 1 ל-12 חודשים").max(12, "בין 1 ל-12 חודשים"),
  })
  .refine((p) => p.schoolId, { message: "צריך לבחור בית ספר", path: ["schoolId"] })
  .refine((p) => p.software !== "other" || p.softwareOther, {
    message: "איזו תוכנה?",
    path: ["softwareOther"],
  });

export type ProfileInput = z.infer<typeof profileSchema>;
