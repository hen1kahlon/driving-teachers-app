import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRest, type FakeRow } from "./fake-rest";

/** Renewing the permission of a network. The networks are played by a stand-in; nothing leaves the computer. */
vi.mock("server-only", () => ({}));
vi.mock("@/lib/social/tokens", () => ({
  sealToken: async (t: string, kind: string, v: string) => `v1:${t}:${kind}:${v}`,
  openToken: async (t: string, kind: string, s: string) => {
    if (!s.startsWith(`v1:${t}:${kind}:`)) throw new Error("wrong key");
    return s.split(":").at(-1)!;
  },
}));
import { freshAccessToken } from "@/lib/social/refresh";

const inMin = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
const row = (over: object = {}) => ({ id: "acc", teacher_id: "t1", status: "active", platform: "tiktok", access_token_enc: "v1:t1:access:old", refresh_token_enc: "v1:t1:refresh:r1", expires_at: inMin(-5), ...over }) as FakeRow & { platform: string; access_token_enc: string; refresh_token_enc: string | null; expires_at: string | null };
const net = (status: number, body: unknown) => vi.fn(async (_url: unknown, _init?: RequestInit) => Response.json(body, { status }));
const run = (r: ReturnType<typeof row>, f: unknown, db = fakeRest([r]).db) => freshAccessToken(db, "t1", "acc", { ...r }, f as typeof fetch, 0);

beforeEach(() => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "gid"); vi.stubEnv("GOOGLE_CLIENT_SECRET", "gs");
  vi.stubEnv("TIKTOK_CLIENT_KEY", "tk"); vi.stubEnv("TIKTOK_CLIENT_SECRET", "ts");
});

describe("renewing a network's permission", () => {
  it("does not ask while the token is good, or when it has no end date", async () => {
    const f = net(200, {});
    expect(await run(row({ expires_at: inMin(60) }), f)).toBe("old");
    expect(await run(row({ platform: "facebook", expires_at: null, refresh_token_enc: null }), f)).toBe("old");
    expect(f).not.toHaveBeenCalled();
  });

  it("tiktok: renews, and keeps the new refresh token instead of the old one", async () => {
    const r = row();
    const f = net(200, { access_token: "new", refresh_token: "r2", expires_in: 86400 });
    expect(await run(r, f)).toBe("new");
    expect(f.mock.calls[0][0]).toBe("https://open.tiktokapis.com/v2/oauth/token/");
    expect(String(f.mock.calls[0][1]!.body)).toBe("client_key=tk&client_secret=ts&grant_type=refresh_token&refresh_token=r1");
    expect(r).toMatchObject({ access_token_enc: "v1:t1:access:new", refresh_token_enc: "v1:t1:refresh:r2", status: "active" });
    expect(new Date(r.expires_at!).getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
  });

  it("google: renews before the end, and keeps the refresh token it has", async () => {
    const r = row({ platform: "youtube", expires_at: inMin(3) });
    const f = net(200, { access_token: "new", expires_in: 3600 });
    expect(await run(r, f)).toBe("new");
    expect(f.mock.calls[0][0]).toBe("https://oauth2.googleapis.com/token");
    expect(r.refresh_token_enc).toBe("v1:t1:refresh:r1");
  });

  it("a permission that was taken away asks the teacher to connect again, also when the answer is 200", async () => {
    for (const status of [400, 200]) await expect(run(row(), net(status, { error: "invalid_grant" }))).rejects.toMatchObject({ code: "token_expired" });
  });

  it("a passing fault does not: the old token is used while it is still good, otherwise the post waits for the teacher", async () => {
    const down = vi.fn(async () => { throw new Error("no network"); });
    expect(await run(row({ expires_at: inMin(4) }), down)).toBe("old");
    for (const f of [down, net(500, {}), net(401, { error: "invalid_client" })]) await expect(run(row(), f)).rejects.toMatchObject({ code: "refresh_temporary" });
  });

  it("two posts at once: the one that comes second uses what the first one received", async () => {
    const stored = row({ access_token_enc: "v1:t1:access:new", refresh_token_enc: "v1:t1:refresh:r2", expires_at: inMin(600) });
    expect(await freshAccessToken(fakeRest([stored]).db, "t1", "acc", row(), net(400, { error: "invalid_grant" }) as unknown as typeof fetch, 0)).toBe("new");
  });

  it("an account that was disconnected meanwhile is not brought back", async () => {
    const stored = row({ status: "disconnected", access_token_enc: "v1:revoked", refresh_token_enc: null });
    await expect(freshAccessToken(fakeRest([stored]).db, "t1", "acc", row(), net(200, { access_token: "new", refresh_token: "r2", expires_in: 60 }) as unknown as typeof fetch, 0)).rejects.toMatchObject({ code: "needs_reconnect" });
    expect(stored).toMatchObject({ status: "disconnected", access_token_enc: "v1:revoked", refresh_token_enc: null });
  });
});
