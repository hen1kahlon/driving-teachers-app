import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { supportEmail } from "@/lib/support/mail";

describe("the support entry alert", () => {
  const m = supportEmail({ scopes: ["expenses", "income"], redeemedAt: "2026-12-24T10:00:00Z", expiresAt: "2026-12-24T10:30:00Z", appUrl: "https://app.example" });
  it("names the time in Israel, the approved areas and the access log", () => {
    expect(m.subject).toContain("תמיכה");
    expect(m.text).toContain("12:00"); // 10:00 UTC is 12:00 in Israel in winter
    expect(m.text).toContain("הוצאות");
    expect(m.text).toContain("https://app.example/support");
  });
  it("has no cancel link, no code and nothing to unsubscribe from", () => {
    expect(m.text).not.toMatch(/cancel|revoke|unsubscribe|token|code=/i);
    expect(m.text.match(/https?:\/\/\S+/g)).toEqual(["https://app.example/support"]);
  });
  it("ignores an unknown area instead of printing it", () => {
    expect(supportEmail({ scopes: ["expenses", "x<script>"], redeemedAt: "2026-12-24T10:00:00Z", expiresAt: "2026-12-24T10:30:00Z", appUrl: "" }).text).not.toContain("script");
  });
});
