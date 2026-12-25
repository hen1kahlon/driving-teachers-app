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

/** Only these two can use the app (docs/DECISIONS.md). */
export const BUSINESS_TYPES = [
  { value: "licensed_dealer", label: "עוסק מורשה" },
  { value: "company", label: "חברה בע\"מ" },
] as const;

/** Today's date in Israel, YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });

function isRealDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * How many teaching vehicles count for the bookkeeping rules: every 3 motorcycles are one vehicle,
 * rounded up. From 5 on, double-entry books are required (docs/tax-rules.md, section 7).
 */
export function countedTeachingVehicles(vehicles: number, motorcycles: number): number {
  return vehicles + Math.ceil(motorcycles / 3);
}

const optionalId = (message: string) =>
  z.preprocess(emptyToUndefined, z.string().refine(isValidIsraeliId, message).transform(normalizeIsraeliId).optional());

const wholeNumber = (message: string) =>
  z.preprocess(emptyToUndefined, z.coerce.number({ message }).int(message).min(0, message).max(200, message));

const oneOrTwoMonths = (message: string) => z.enum(["1", "2"], { message }).transform(Number);

export const profileSchema = z
  .object({
    businessType: z.enum(["licensed_dealer", "company"], { message: "צריך לבחור סוג עסק" }),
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
    ownerId: z
      .string()
      .refine(isValidIsraeliId, "מספר ת.ז לא תקין")
      .transform(normalizeIsraeliId),
    dealerNumber: optionalId("מספר עוסק לא תקין"),
    companyNumber: optionalId("מספר ח.פ לא תקין"),
    businessName: z.preprocess(emptyToUndefined, z.string().trim().max(120, "השם ארוך מדי").optional()),
    street: z.string().trim().min(2, "צריך רחוב ומספר").max(120, "הכתובת ארוכה מדי"),
    city: z.string().trim().min(2, "צריך יישוב").max(60, "שם היישוב ארוך מדי"),
    zip: z.preprocess(emptyToUndefined, z.string().trim().regex(/^\d{7}$/, "מיקוד הוא 7 ספרות").optional()),
    openedOn: z
      .string()
      .refine(isRealDate, "צריך תאריך פתיחה")
      .refine((v) => v >= "1948-01-01" && v <= today(), "תאריך הפתיחה לא הגיוני"),
    taxFileNumber: z.preprocess(emptyToUndefined, z.string().trim().regex(/^\d{5,9}$/, "מספר תיק הוא 5 עד 9 ספרות").optional()),
    vatPeriodMonths: oneOrTwoMonths("צריך לבחור כל כמה זמן מדווחים"),
    vatDetailed: z.enum(["yes", "no", "unknown"], { message: "צריך לבחור תשובה" }),
    advanceMethod: z.enum(["rate", "amount", "none", "unknown"], { message: "צריך לבחור תשובה" }),
    advanceRate: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ message: "אחוז לא תקין" })
        .min(0.01, "אחוז לא תקין")
        .max(100, "אחוז לא תקין")
        .transform((n) => Math.round(n * 100) / 100)
        .optional(),
    ),
    advancePeriodMonths: z.preprocess(emptyToUndefined, oneOrTwoMonths("צריך לבחור כל כמה זמן משלמים").optional()),
    booksBasis: z.enum(["cash", "accrual", "unknown"], { message: "צריך לבחור תשובה" }),
    teachingVehicles: wholeNumber("צריך מספר, גם אם הוא 0"),
    teachingMotorcycles: wholeNumber("צריך מספר, גם אם הוא 0"),
    hasEmployees: z.enum(["yes", "no"], { message: "צריך לבחור תשובה" }).transform((v) => v === "yes"),
    filingAccess: z.enum(["personal_area", "smart_card", "representative", "none"], { message: "צריך לבחור תשובה" }),
    detailsConfirmed: z.literal("on", { message: "צריך לאשר שהפרטים נכונים" }),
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
  })
  .refine((p) => p.businessType !== "company" || p.companyNumber, { message: "צריך מספר ח.פ", path: ["companyNumber"] })
  .refine((p) => p.businessType !== "company" || !p.companyNumber || p.companyNumber !== p.ownerId, {
    message: "כאן צריך את מספר החברה, לא את הת.ז שלך",
    path: ["companyNumber"],
  })
  .refine((p) => p.businessType !== "company" || p.businessName, {
    message: "צריך את שם החברה, כמו ברשם החברות",
    path: ["businessName"],
  })
  .refine((p) => p.advanceMethod !== "rate" || p.advanceRate !== undefined, { message: "מה האחוז?", path: ["advanceRate"] })
  .refine((p) => p.advanceMethod !== "rate" || p.advancePeriodMonths !== undefined, {
    message: "צריך לבחור כל כמה זמן משלמים",
    path: ["advancePeriodMonths"],
  })
  .refine((p) => p.teachingVehicles + p.teachingMotorcycles > 0, {
    message: "צריך לפחות רכב לימוד או אופנוע אחד",
    path: ["teachingVehicles"],
  });

export type ProfileInput = z.infer<typeof profileSchema>;

/**
 * The business facts as they are stored. Answers that do not belong to the chosen type
 * (left over from switching it on screen) are dropped here, not saved.
 */
export function businessFacts(p: ProfileInput) {
  const company = p.businessType === "company";
  const byRate = p.advanceMethod === "rate";
  return {
    businessNumber: company ? p.companyNumber! : (p.dealerNumber ?? p.ownerId),
    businessName: p.businessName ?? p.fullName,
    advanceRate: byRate ? p.advanceRate! : null,
    advancePeriodMonths: byRate ? p.advancePeriodMonths! : null,
  };
}
