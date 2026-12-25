import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { SCHEDULED_PATHS } from "@/lib/scheduled";

// Nobody is signed in: exactly how the scheduler reaches the app.
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims: async () => ({ data: null }) } }) }));

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://fake.test";
process.env.SUPABASE_SECRET_KEY = "key";
process.env.APP_URL = "https://app.test";
process.env.CRON_SECRET = "test-cron-secret";

const redirectOf = async (path: string) => {
  const { proxy } = await import("@/proxy");
  return (await proxy(new NextRequest(`https://app.test${path}`, { method: "POST" }))).headers.get("location");
};

describe("scheduled jobs reach the app", () => {
  it.each([...SCHEDULED_PATHS])("%s is not sent to the login page, and exists", async (path) => {
    expect(await redirectOf(path)).toBeNull();
    expect(existsSync(join(import.meta.dirname, "../../src/app", path, "route.ts"))).toBe(true);
  });

  it("the waiting mails are one of the jobs", () => {
    expect(SCHEDULED_PATHS).toContain("/api/support/mail");
  });

  it("everything else still needs a sign-in, also addresses that only look similar", async () => {
    for (const path of ["/home", "/admin", "/expenses", "/api/support", "/api/support/mail/x", "/videos/delete"]) {
      expect(await redirectOf(path)).toBe("https://app.test/login");
    }
  });
});

describe("the worker calls them", () => {
  let callScheduled: () => Promise<void>;
  beforeAll(async () => { ({ callScheduled } = await import("../../worker/edit-worker")); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it("all jobs, with the secret; one that fails does not stop the others and is written to the log", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).endsWith("/api/publish/run")) throw new Error("network");
      return new Response(null, String(url).endsWith("/api/support/mail") ? { status: 307, headers: { location: "/login" } } : { status: 200 });
    });
    await callScheduled();

    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(SCHEDULED_PATHS.map((p) => `https://app.test${p}`));
    for (const [, init] of fetch.mock.calls) expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-cron-secret");
    const lines = log.mock.calls.map(([l]) => JSON.parse(String(l)));
    expect(lines).toEqual([
      { event: "scheduled.call_failed", path: "/api/publish/run", code: "network" },
      { event: "scheduled.call_failed", path: "/api/support/mail", code: 307 },
    ]);
    expect(JSON.stringify(lines)).not.toContain("test-cron-secret");

    // Once a minute, not on every loop.
    await callScheduled();
    expect(fetch).toHaveBeenCalledTimes(SCHEDULED_PATHS.length);
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    await callScheduled();
    expect(fetch).toHaveBeenCalledTimes(SCHEDULED_PATHS.length * 2);
  });
});
