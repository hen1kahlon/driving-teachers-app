import { describe, expect, it } from "vitest";
import { isValidIsraeliId, normalizePhone, profileSchema } from "@/lib/validation";

describe("Israeli id check digit", () => {
  it.each(["000000018", "123456782", "39337423", "516179157"])("accepts %s", (id) => {
    expect(isValidIsraeliId(id)).toBe(true);
  });
  it.each(["123456789", "000000000", "12", "abc", "1234567890"])("rejects %s", (id) => {
    expect(isValidIsraeliId(id)).toBe(false);
  });
});

describe("phone", () => {
  it.each([
    ["050-1234567", "0501234567"],
    ["+972 50 123 4567", "0501234567"],
    ["03-1234567", "031234567"],
    ["077-1234567", "0771234567"],
  ])("normalizes %s", (raw, out) => expect(normalizePhone(raw)).toBe(out));
  it.each(["12345", "050-12345", "+1 202 555 0100"])("rejects %s", (raw) => expect(normalizePhone(raw)).toBeNull());
});

describe("profile form", () => {
  const base = {
    fullName: "ישראל ישראלי",
    phone: "050-1234567",
    nationalId: "123456782",
    schoolId: "3f1c2b8e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
    software: "adi_mobile",
    reportPeriodMonths: "2",
  };
  it("accepts a minimal valid profile, accountant optional", () => {
    const r = profileSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.reportPeriodMonths).toBe(2);
  });
  it("requires a school", () => {
    expect(profileSchema.safeParse({ ...base, schoolId: "" }).success).toBe(false);
  });
  it("requires the name of 'other' software", () => {
    expect(profileSchema.safeParse({ ...base, software: "other" }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, software: "other", softwareOther: "תוכנה X" }).success).toBe(true);
  });
  it("lets the teacher choose the report period, within 1 to 12 months", () => {
    expect(profileSchema.safeParse({ ...base, reportPeriodMonths: "1" }).success).toBe(true);
    expect(profileSchema.safeParse({ ...base, reportPeriodMonths: "13" }).success).toBe(false);
  });
  it("Hebrew error messages", () => {
    const r = profileSchema.safeParse({ ...base, nationalId: "123456789" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe("מספר ת.ז או ח.פ לא תקין");
  });
});
