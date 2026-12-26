/** Pure rules for inquiries (leads). No database, no personal data in logs. */
import { durationText } from "@/lib/he";

export const SOURCES = ["instagram", "tiktok", "facebook", "google", "easy", "referral", "whatsapp", "qr", "video", "direct"] as const;
export type Source = (typeof SOURCES)[number];
export const SOURCE_HE: Record<Source, string> = {
  instagram: "אינסטגרם", tiktok: "טיקטוק", facebook: "פייסבוק", google: "גוגל", easy: "איזי",
  referral: "המלצה", whatsapp: "וואטסאפ", qr: "קוד QR", video: "סרטון", direct: "ישיר",
};
export const LICENSES = ["A", "A1", "A2", "upgrade", "B", "other"] as const;
export type License = (typeof LICENSES)[number];
export const LICENSE_HE: Record<License, string> = {
  A: "רישיון A", A1: "רישיון A1", A2: "רישיון A2", upgrade: "העלאת דרגה", B: "רכב אוטומטי (B)", other: "אחר",
};
export const THEORY = ["done", "studying", "not_started", "unknown"] as const;
export type Theory = (typeof THEORY)[number];
export const THEORY_HE: Record<Theory, string> = { done: "עברתי תיאוריה", studying: "לומד/ת תיאוריה", not_started: "עוד לא התחלתי", unknown: "לא יודע/ת" };
export const STATUSES = ["new", "contacted", "lesson", "closed"] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_HE: Record<Status, string> = { new: "חדשה", contacted: "נפתחה שיחה", lesson: "נקבע שיעור", closed: "לא התקדם" };

export function sourceFrom(raw: unknown): Source {
  const s = typeof raw === "string" ? raw.toLowerCase() : "";
  return (SOURCES as readonly string[]).includes(s) ? (s as Source) : "direct";
}

/** Israeli mobile or landline, with or without +972 / dashes. Returns local form (0521234567) or null. */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let d = raw.replace(/[\s\-().]/g, "");
  if (d.startsWith("+972")) d = "0" + d.slice(4);
  else if (d.startsWith("972")) d = "0" + d.slice(3);
  return /^0[0-9]{8,9}$/.test(d) ? d : null;
}

export type LeadInput = {
  firstName: string; phone: string; license: License; area: string | null; theory: Theory;
  preferredTimes: string | null; isMinor: boolean; source: Source;
};

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

export function validateLead(f: Record<string, unknown>, source: unknown): { ok: true; lead: LeadInput } | { ok: false; error: string } {
  const firstName = clean(f.firstName, 40);
  if (firstName.length < 1) return { ok: false, error: "name" };
  const phone = normalizePhone(f.phone);
  if (!phone) return { ok: false, error: "phone" };
  const license = (LICENSES as readonly string[]).includes(String(f.license)) ? (f.license as License) : null;
  if (!license) return { ok: false, error: "license" };
  if (f.consent !== "on" && f.consent !== true) return { ok: false, error: "consent" };
  const theory = (THEORY as readonly string[]).includes(String(f.theory)) ? (f.theory as Theory) : "unknown";
  return {
    ok: true,
    lead: {
      firstName, phone, license, theory,
      area: clean(f.area, 60) || null,
      preferredTimes: clean(f.preferredTimes, 120) || null,
      isMinor: f.isMinor === "on" || f.isMinor === true,
      source: sourceFrom(source),
    },
  };
}

export const ERROR_HE: Record<string, string> = {
  name: "צריך לכתוב שם פרטי.", phone: "מספר הטלפון לא נראה תקין.", license: "צריך לבחור סוג רישיון.",
  consent: "צריך לאשר שמותר ליצור קשר.", limit: "נשלחו הרבה פניות. אפשר לנסות שוב מאוחר יותר.", closed: "הדף לא זמין כרגע.",
  failed: "השליחה לא הצליחה. הפרטים שמילאתם עוד כאן, ואפשר לנסות שוב.",
};

/** wa.me link: works with WhatsApp and WhatsApp Business. */
export function waLink(localPhone: string, text: string): string {
  return `https://wa.me/972${localPhone.replace(/^0/, "")}?text=${encodeURIComponent(text)}`;
}

export function replyText(opts: { firstName: string; teacherName: string; license: License; isMinor: boolean }): string {
  const what = LICENSE_HE[opts.license];
  const base = `היי ${opts.firstName}, כאן ${opts.teacherName}. קיבלתי את הפנייה שלך (${what}). נעים להכיר! מתי נוח לך לדבר? אם לא רלוונטי, כתוב/י "לא מעוניין" ולא אפנה שוב.`;
  return opts.isMinor ? `${base} מאחר שמדובר בגיל מתחת ל-18, נצטרך גם לדבר עם ההורה.` : base;
}

export function minutesBetween(from: string, to: string): number {
  return Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000));
}

export function median(nums: number[]): number | null {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export type LeadLite = { source: string; status: string; created_at: string; first_response_at: string | null };

export function leadStats(leads: LeadLite[]) {
  const responses = leads.filter((l) => l.first_response_at).map((l) => minutesBetween(l.created_at, l.first_response_at!));
  const bySource = new Map<string, { total: number; lessons: number }>();
  for (const l of leads) {
    const e = bySource.get(l.source) ?? { total: 0, lessons: 0 };
    e.total += 1;
    if (l.status === "lesson") e.lessons += 1;
    bySource.set(l.source, e);
  }
  return {
    total: leads.length,
    waiting: leads.filter((l) => l.status === "new").length,
    medianResponseMinutes: median(responses),
    bySource: [...bySource.entries()].map(([source, v]) => ({ source, ...v })).sort((a, b) => b.total - a.total),
  };
}

export function fmtMinutes(m: number | null): string {
  return m === null ? "אין עדיין" : m < 1 ? "פחות מדקה" : durationText(m);
}
