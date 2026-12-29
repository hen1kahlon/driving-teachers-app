import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signedName, TERMS, TERMS_VERSION } from "@/lib/terms";

describe("terms of use", () => {
  it("a change of the text comes with a new version, so that every teacher signs what is written", () => {
    // Changed the text? Put a new date in TERMS_VERSION, and only then update this line.
    expect([TERMS_VERSION, createHash("sha256").update(JSON.stringify(TERMS)).digest("hex").slice(0, 16)]).toEqual(["29.12.2026", "97cb665178d4ae7e"]);
  });
  it("a signature is a first and a last name", () => {
    expect(signedName("  ישראלה   מומצאת ")).toBe("ישראלה מומצאת");
    expect(signedName("ז'קלין בן-דוגמה")).toBe("ז'קלין בן-דוגמה");
    expect(signedName("Dana Example")).toBe("Dana Example");
    for (const bad of ["", "ישראלה", "123 456", "א ".repeat(60), "<b> x"]) expect(signedName(bad)).toBeNull();
  });
});
