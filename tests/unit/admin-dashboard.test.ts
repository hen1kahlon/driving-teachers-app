import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/components/TestBanner", () => ({ TestBanner: () => null }));
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("../../src/app/admin/guard", () => ({ requireAdmin: vi.fn() }));
import { attentionItems, type Dashboard } from "../../src/app/admin/dashboard/page";

const calm: Dashboard["attention"] = { gates_open: [], failed_alerts: 0, email_notices_failed: 0, posts_unknown: 0, uploads_stuck: 0, support_open: 0, near_quota: 0 };

describe("what needs attention", () => {
  it("is empty when all is well and the admin address is set", () => {
    expect(attentionItems(calm, false)).toEqual([]);
  });
  it("lists each problem in plain words, and the missing admin address first", () => {
    const t = attentionItems({ ...calm, failed_alerts: 2, posts_unknown: 1, uploads_stuck: 3, near_quota: 4, gates_open: ["KMS"] }, true).map((i) => i.text);
    expect(t[0]).toContain("ADMIN_ALERT_EMAIL");
    expect(t.some((x) => x.includes("2 התראות תמיכה"))).toBe(true);
    expect(t.some((x) => x.includes("1 פוסטים שלא ידוע"))).toBe(true);
    expect(t.some((x) => x.includes("3 העלאות תקועות"))).toBe(true);
    expect(t.some((x) => x.includes("4 מורים קרובים"))).toBe(true);
    expect(t.some((x) => x.includes("שער השקה פתוח: KMS"))).toBe(true);
  });
});
