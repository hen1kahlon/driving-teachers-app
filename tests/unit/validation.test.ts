import { describe, expect, it } from "vitest";
import { businessFacts, countedTeachingVehicles, isValidIsraeliId, normalizePhone, profileSchema } from "@/lib/validation";

describe("Israeli id check digit", () => {
  it.each(["000000018", "000000026", "000000034", "0000042"])("accepts %s", (id) => {
    expect(isValidIsraeliId(id)).toBe(true);
  });
  it.each(["000000019", "000000000", "12", "abc", "0000000018"])("rejects %s", (id) => {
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
    businessType: "licensed_dealer",
    ownerId: "000000018",
    street: "הרצל 1",
    city: "חיפה",
    openedOn: "2020-01-15",
    vatPeriodMonths: "2",
    vatDetailed: "unknown",
    advanceMethod: "none",
    booksBasis: "cash",
    teachingVehicles: "1",
    teachingMotorcycles: "0",
    hasEmployees: "no",
    filingAccess: "personal_area",
    detailsConfirmed: "on",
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
    const r = profileSchema.safeParse({ ...base, ownerId: "000000019" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe("מספר ת.ז לא תקין");
  });
  const company = { ...base, businessType: "company", companyNumber: "000000026", businessName: "חברה לדוגמה בע\"מ" };
  const errorsOf = (input: Record<string, unknown>) => {
    const r = profileSchema.safeParse(input);
    return r.success ? [] : r.error.issues.map((i) => String(i.path[0]));
  };

  it.each(["exempt_dealer", "small_business", "", undefined])("accepts only a licensed dealer or a company, not %s", (businessType) => {
    expect(errorsOf({ ...base, businessType })).toContain("businessType");
  });

  it.each([
    "ownerId", "street", "city", "openedOn", "vatPeriodMonths", "vatDetailed", "advanceMethod",
    "booksBasis", "teachingVehicles", "teachingMotorcycles", "hasEmployees", "filingAccess", "detailsConfirmed",
  ])("does not let sign-up continue without %s", (field) => {
    expect(errorsOf({ ...base, [field]: "" })).toContain(field);
    expect(errorsOf({ ...base, [field]: undefined })).toContain(field);
  });

  it("asks a company for its own number and registered name", () => {
    expect(errorsOf(company)).toEqual([]);
    expect(errorsOf({ ...company, companyNumber: "" })).toContain("companyNumber");
    expect(errorsOf({ ...company, companyNumber: company.ownerId })).toContain("companyNumber");
    expect(errorsOf({ ...company, businessName: "" })).toContain("businessName");
  });

  it("asks for the rate and its period only when the advance is by rate", () => {
    expect(errorsOf({ ...base, advanceMethod: "rate" })).toEqual(expect.arrayContaining(["advanceRate", "advancePeriodMonths"]));
    expect(errorsOf({ ...base, advanceMethod: "rate", advanceRate: "3.5", advancePeriodMonths: "2" })).toEqual([]);
    for (const advanceRate of ["0", "101", "abc"]) {
      expect(errorsOf({ ...base, advanceMethod: "rate", advanceRate, advancePeriodMonths: "2" })).toContain("advanceRate");
    }
  });

  it("refuses an impossible or future opening date", () => {
    for (const openedOn of ["2020-02-31", "2999-01-01", "15/01/2020"]) expect(errorsOf({ ...base, openedOn })).toContain("openedOn");
  });

  it("needs at least one teaching vehicle, and a motorcycle alone is enough", () => {
    expect(errorsOf({ ...base, teachingVehicles: "0" })).toContain("teachingVehicles");
    expect(errorsOf({ ...base, teachingVehicles: "0", teachingMotorcycles: "2" })).toEqual([]);
  });

  it("compares documents with the business number: the company, or the dealer number, or the id", () => {
    expect(businessFacts(profileSchema.parse(company)).businessNumber).toBe("000000026");
    expect(businessFacts(profileSchema.parse(base)).businessNumber).toBe("000000018");
    expect(businessFacts(profileSchema.parse({ ...base, dealerNumber: "000000034" })).businessNumber).toBe("000000034");
  });

  it("drops answers that no longer belong to the chosen options", () => {
    const f = businessFacts(profileSchema.parse({ ...base, companyNumber: "000000026", advanceRate: "3", advancePeriodMonths: "1" }));
    expect(f).toEqual({ businessNumber: "000000018", businessName: "ישראל ישראלי", advanceRate: null, advancePeriodMonths: null });
  });
});

describe("teaching vehicles for the bookkeeping rules", () => {
  it.each([[4, 0, 4], [4, 1, 5], [0, 3, 1], [0, 4, 2], [1, 0, 1]])("%i vehicles and %i motorcycles count as %i", (v, m, out) =>
    expect(countedTeachingVehicles(v, m)).toBe(out));
});
