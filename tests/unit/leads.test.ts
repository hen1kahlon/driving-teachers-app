import { describe, expect, it } from "vitest";
import { fmtMinutes, leadStats, median, normalizePhone, replyText, sourceFrom, validateLead, waLink } from "@/lib/leads/rules";

const ok = { firstName: "דנה", phone: "050-123 4567", license: "A2", consent: "on" };

describe("leads rules", () => {
  it("normalizes Israeli phones", () => {
    expect(normalizePhone("050-123 4567")).toBe("0501234567");
    expect(normalizePhone("+972501234567")).toBe("0501234567");
    expect(normalizePhone("972 50 1234567")).toBe("0501234567");
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });
  it("accepts a valid inquiry and tags the source", () => {
    const r = validateLead(ok, "Instagram");
    expect(r.ok && r.lead.source).toBe("instagram");
    expect(r.ok && r.lead.phone).toBe("0501234567");
  });
  it("falls back to direct for unknown sources", () => {
    expect(sourceFrom("evil'; drop")).toBe("direct");
    expect(sourceFrom(undefined)).toBe("direct");
  });
  it("rejects missing name, bad phone, bad license and missing consent", () => {
    expect(validateLead({ ...ok, firstName: "  " }, "").ok).toBe(false);
    expect(validateLead({ ...ok, phone: "abc" }, "")).toMatchObject({ ok: false, error: "phone" });
    expect(validateLead({ ...ok, license: "Z" }, "")).toMatchObject({ ok: false, error: "license" });
    expect(validateLead({ ...ok, consent: undefined }, "")).toMatchObject({ ok: false, error: "consent" });
  });
  it("strips markup and control characters and limits length", () => {
    const r = validateLead({ ...ok, firstName: "<b>דנה</b>\u0000" + "x".repeat(100) }, "");
    expect(r.ok && r.lead.firstName.includes("<")).toBe(false);
    expect(r.ok && r.lead.firstName.length).toBeLessThanOrEqual(40);
  });
  it("marks a minor", () => {
    const r = validateLead({ ...ok, isMinor: "on" }, "");
    expect(r.ok && r.lead.isMinor).toBe(true);
  });
  it("builds a WhatsApp link that works for Business too", () => {
    const l = waLink("0501234567", "היי דנה");
    expect(l.startsWith("https://wa.me/972501234567?text=")).toBe(true);
    expect(decodeURIComponent(l.split("text=")[1])).toBe("היי דנה");
  });
  it("adds a parent note for a minor, and no price", () => {
    const t = replyText({ firstName: "דנה", teacherName: "חן", license: "A2", isMinor: true });
    expect(t).toContain("ההורה");
    expect(t).not.toMatch(/₪|\d{3,}/);
    expect(replyText({ firstName: "דנה", teacherName: "חן", license: "A2", isMinor: false })).not.toContain("ההורה");
  });
  it("computes median and stats by source", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 9])).toBe(5);
    expect(median([2, 4])).toBe(3);
    const t0 = "2026-12-23T10:00:00Z";
    const s = leadStats([
      { source: "instagram", status: "lesson", created_at: t0, first_response_at: "2026-12-23T10:10:00Z" },
      { source: "instagram", status: "new", created_at: t0, first_response_at: null },
      { source: "google", status: "contacted", created_at: t0, first_response_at: "2026-12-23T10:30:00Z" },
    ]);
    expect(s.total).toBe(3);
    expect(s.waiting).toBe(1);
    expect(s.medianResponseMinutes).toBe(20);
    expect(s.bySource[0]).toEqual({ source: "instagram", total: 2, lessons: 1 });
  });
  it("formats minutes", () => {
    expect(fmtMinutes(null)).toBe("אין עדיין");
    expect(fmtMinutes(12)).toBe("12 דקות");
    expect(fmtMinutes(1)).toBe("דקה אחת");
    expect(fmtMinutes(120)).toBe("שעתיים");
  });
});
