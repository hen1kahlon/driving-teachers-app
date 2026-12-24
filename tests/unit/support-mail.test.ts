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

import { adminAlertEmail, emailChangeEmail } from "@/lib/support/mail";

describe("the notice to the old address", () => {
  const m = emailChangeEmail({ changedAt: "2026-12-24T10:00:00Z", newHint: "a***@gmail.com", appUrl: "https://app.example" });
  it("names the time in Israel and a masked new address, nothing else about the account", () => {
    expect(m.text).toContain("12:00");
    expect(m.text).toContain("a***@gmail.com");
    expect(m.text.match(/https?:\/\/\S+/g)).toEqual(["https://app.example/support"]);
  });
  it("has no link that acts on the account", () => {
    expect(m.text).not.toMatch(/cancel|revoke|confirm|token|code=|unsubscribe/i);
  });
});

describe("the admin alert for a failed teacher alert", () => {
  const m = adminAlertEmail({ failedSince: "2026-12-24T10:00:00Z", errorCode: "http_500", appUrl: "https://app.example" });
  it("has the time, the error code and a link to the admin page, with no name and no address", () => {
    expect(m.text).toContain("12:00");
    expect(m.text).toContain("http_500");
    expect(m.text.match(/https?:\/\/\S+/g)).toEqual(["https://app.example/admin"]);
    expect(m.text).not.toMatch(/@/);
  });
  it("copes with a missing error code", () => {
    expect(adminAlertEmail({ failedSince: "2026-12-24T10:00:00Z", errorCode: null, appUrl: "" }).text).toContain("לא ידוע");
  });
});
