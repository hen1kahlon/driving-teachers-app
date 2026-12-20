import { afterEach, describe, expect, it, vi } from "vitest";
import { logEvent } from "@/lib/log";

describe("logEvent keeps personal content out of logs", () => {
  afterEach(() => vi.restoreAllMocks());
  it("drops every key that is not on the allowlist", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logEvent({
      event: "profile.save",
      status: "ok",
      // keys below are not on the allowlist and must be dropped
      nationalId: "CANARY-039337423",
      email: "canary@example.com",
      fullName: "CANARY NAME",
    });
    const line = spy.mock.calls[0][0] as string;
    expect(line).toBe('{"event":"profile.save","status":"ok"}');
    expect(line).not.toMatch(/CANARY|canary/);
  });
});
