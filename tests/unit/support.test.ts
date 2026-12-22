import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generateCode, grantState, hashCode, normalizeCode, parseDuration, parseScopes, safeAuditDetails } from "../../src/lib/support/grant";

const NOW = new Date("2026-12-23T10:00:00Z");
const iso = (mins: number) => new Date(NOW.getTime() + mins * 60000).toISOString();

describe("support codes", () => {
  it("makes 8 digits, with leading zeros kept", () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{8}$/);
  });
  it("accepts spaces and dashes, rejects anything else", () => {
    expect(normalizeCode("1234 5678")).toBe("12345678");
    expect(normalizeCode("1234-5678")).toBe("12345678");
    expect(normalizeCode("1234567")).toBeNull();
    expect(normalizeCode("1234567a")).toBeNull();
  });
  it("hash is keyed and stable", () => {
    expect(hashCode("12345678", "k1")).toBe(hashCode("12345678", "k1"));
    expect(hashCode("12345678", "k1")).not.toBe(hashCode("12345678", "k2"));
    expect(hashCode("12345678", "k1")).not.toContain("12345678");
  });
});

describe("grant state", () => {
  const base = { code_expires_at: iso(30), redeemed_at: null, access_expires_at: null, revoked_at: null };
  it("waiting, then code expired", () => {
    expect(grantState(base, NOW)).toBe("waiting");
    expect(grantState({ ...base, code_expires_at: iso(-1) }, NOW)).toBe("code_expired");
  });
  it("active until the access time, then ended", () => {
    const g = { ...base, redeemed_at: iso(-5), access_expires_at: iso(25) };
    expect(grantState(g, NOW)).toBe("active");
    expect(grantState({ ...g, access_expires_at: iso(-1) }, NOW)).toBe("ended");
  });
  it("revoked wins over everything", () => {
    expect(grantState({ ...base, redeemed_at: iso(-5), access_expires_at: iso(25), revoked_at: iso(-1) }, NOW)).toBe("revoked");
  });
});

describe("inputs", () => {
  it("scopes are limited to the known ones", () => {
    expect(parseScopes(["expenses", "passwords", "income"])).toEqual(["expenses", "income"]);
    expect(parseScopes(["x"])).toEqual([]);
  });
  it("duration falls back to 30", () => {
    expect(parseDuration("60")).toBe(60);
    expect(parseDuration("9999")).toBe(30);
    expect(parseDuration(null)).toBe(30);
  });
  it("audit details drop anything that could hold personal content", () => {
    const out = safeAuditDetails({ scope: "expenses", count: 3, student_name: "x", amount: 100, vendor: "y", scopes: ["income"] });
    expect(out).toEqual({ scope: "expenses", count: 3, scopes: ["income"] });
  });
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

describe("admin area never touches student or accountant personal data", () => {
  const forbidden = ["income_lines", "customer_name", "national_id", "accountant_name", "accountant_email", "decryptFields", "file_path", "createSignedUrl", "storage"];
  for (const file of sources("src/app/admin")) {
    it(file, () => {
      const text = readFileSync(file, "utf8");
      for (const word of forbidden) expect(text, `${file} mentions ${word}`).not.toContain(word);
    });
  }
});
