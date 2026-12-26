import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sendPackageEmail } from "@/lib/accountant/send";

const args = { packageId: "p1", to: "cpa@example.com", teacherName: "מורה לדוגמה", periodText: "נובמבר 2026", fileName: "a.zip", zip: new Uint8Array([1]), maxBytes: 10 };
const answer = (f: () => Promise<Response>) => { const m = vi.fn(async (_u: unknown, _i?: RequestInit) => f()); vi.stubGlobal("fetch", m); return m; };
const keyOf = (m: ReturnType<typeof answer>, n: number) => (m.mock.calls[n][1]!.headers as Record<string, string>)["idempotency-key"];

beforeEach(() => { vi.stubEnv("RESEND_API_KEY", "test"); vi.stubEnv("MAIL_FROM", "app@example.com"); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("mailing the package", () => {
  it("two taps carry the same key, so it is mailed once; another address or package gets its own", async () => {
    const m = answer(async () => Response.json({ id: "x" }));
    expect(await sendPackageEmail(args)).toEqual({ ok: true });
    await sendPackageEmail(args);
    await sendPackageEmail({ ...args, to: "other@example.com" });
    await sendPackageEmail({ ...args, packageId: "p2" });
    expect(keyOf(m, 0)).toBe(keyOf(m, 1));
    expect(new Set([0, 2, 3].map((n) => keyOf(m, n))).size).toBe(3);
    expect(keyOf(m, 0)).not.toContain("cpa"); // no address in a header
  });
  it("a second tap while the first is on its way is not a failure", async () => {
    answer(async () => Response.json({}, { status: 409 }));
    expect(await sendPackageEmail(args)).toEqual({ ok: false, reason: "in_progress" });
  });
  it("no answer or a refusal is a failure, not a crash", async () => {
    answer(async () => { throw new Error("no network"); });
    expect(await sendPackageEmail(args)).toEqual({ ok: false, reason: "provider_error" });
    answer(async () => Response.json({}, { status: 500 }));
    expect(await sendPackageEmail(args)).toEqual({ ok: false, reason: "provider_error" });
  });
});
