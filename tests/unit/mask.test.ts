import { describe, expect, it } from "vitest";
import { maskOf, PRIVATE_FIELDS, withKept, type PrivateField } from "../../src/lib/mask";

describe("private details", () => {
  const stored = Object.fromEntries(PRIVATE_FIELDS.map((f) => [f, `stored-${f}`])) as Record<PrivateField, string>;

  it("shows at most the last two digits, and nothing of an address", () => {
    expect(maskOf("ownerId", "000000018")).toBe("•••••••18");
    expect(maskOf("phone", "0501234567")).toBe("•••••••67");
    expect(maskOf("taxFileNumber", "12345")).toBe("•••••••");
    for (const f of ["street", "city", "zip"] as const) expect(maskOf(f, "1234567")).toBe("•••••••");
    expect(maskOf("accountantEmail", "accountant@example.com")).toBe("a•••@•••");
  });

  it("a field that stayed masked keeps what is stored, and a shown one takes what was typed", () => {
    const form = new FormData();
    form.append("kept", "ownerId");
    form.append("kept", "street");
    form.append("phone", "0509876543");
    form.append("dealerNumber", "");
    expect(withKept(form, stored)).toEqual({ ownerId: "stored-ownerId", street: "stored-street", phone: "0509876543", dealerNumber: "" });
  });

  it("only known private fields can be kept", () => {
    const form = new FormData();
    form.append("kept", "fullName");
    form.append("kept", "__proto__");
    expect(withKept(form, stored)).toEqual({});
  });
});
