import { beforeAll, describe, expect, it } from "vitest";
import { publishFacebook, publishInstagram, publishTikTok, publishYouTube, PublishError, type PublishInput } from "../../src/lib/social/adapters";

beforeAll(() => {
  process.env.OAUTH_STATE_KEY = "test-state-key";
});

const ok = (body: unknown, headers: Record<string, string> = {}, status = 200) => new Response(JSON.stringify(body), { status, headers });

function mock(answers: Response[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const a = answers.shift();
    if (!a) throw new Error("unexpected call");
    return a;
  }) as unknown as typeof fetch;
  return { f, calls };
}
const base = (f: typeof fetch): PublishInput => ({ token: "T", externalId: "123", caption: "שלום", videoUrl: "https://v/x.mp4", fetchBytes: async () => new Uint8Array(25), fetch: f, sleep: async () => {} });

describe("adapters", () => {
  it("instagram: container, wait until finished, publish", async () => {
    const { f, calls } = mock([ok({ id: "C1" }), ok({ status_code: "IN_PROGRESS" }), ok({ status_code: "FINISHED" }), ok({ id: "P1" })]);
    expect(await publishInstagram(base(f))).toEqual({ externalPostId: "P1" });
    expect(calls[0].url).toContain("/123/media");
    expect(JSON.parse(String(calls[0].init!.body))).toMatchObject({ media_type: "REELS", video_url: "https://v/x.mp4", caption: "שלום" });
    expect(calls[3].url).toContain("/123/media_publish");
  });
  it("instagram: a processing error stops it before publishing", async () => {
    const { f, calls } = mock([ok({ id: "C1" }), ok({ status_code: "ERROR" })]);
    await expect(publishInstagram(base(f))).rejects.toMatchObject({ code: "ig_processing_failed" });
    expect(calls).toHaveLength(2);
  });
  it("facebook: start, upload by link, finish as published", async () => {
    const { f, calls } = mock([ok({ video_id: "V", upload_url: "https://up/x" }), ok({ success: true }), ok({ success: true })]);
    expect(await publishFacebook(base(f))).toEqual({ externalPostId: "V" });
    expect((calls[1].init!.headers as Record<string, string>).file_url).toBe("https://v/x.mp4");
    expect(JSON.parse(String(calls[2].init!.body))).toMatchObject({ upload_phase: "finish", video_state: "PUBLISHED" });
  });
  it("youtube: resumable upload with #Shorts", async () => {
    const { f, calls } = mock([new Response(null, { status: 200, headers: { location: "https://up/yt" } }), ok({ id: "YT1" })]);
    expect(await publishYouTube(base(f))).toEqual({ externalPostId: "YT1" });
    expect(String(calls[0].init!.body)).toContain("#Shorts");
    expect(calls[1].url).toBe("https://up/yt");
  });
  it("tiktok: init, upload the bytes with a range", async () => {
    const { f, calls } = mock([ok({ data: { publish_id: "TT1", upload_url: "https://up/tt" } }), new Response(null, { status: 201 })]);
    expect(await publishTikTok(base(f))).toEqual({ externalPostId: "TT1" });
    expect((calls[1].init!.headers as Record<string, string>)["content-range"]).toBe("bytes 0-24/25");
  });
  it("a network refusal becomes a short code", async () => {
    const { f } = mock([ok({}, {}, 401)]);
    await expect(publishFacebook(base(f))).rejects.toBeInstanceOf(PublishError);
    const { f: f2 } = mock([ok({}, {}, 403)]);
    await expect(publishFacebook(base(f2))).rejects.toMatchObject({ code: "fb_start_403" });
  });
});

describe("oauth state", () => {
  it("accepts its own state for the same teacher and provider only", async () => {
    const { makeState, readState } = await import("../../src/lib/social/oauth");
    const s = makeState("t1", "meta");
    expect(readState(s, "t1", "meta")).toBe(true);
    expect(readState(s, "t2", "meta")).toBe(false);
    expect(readState(s, "t1", "google")).toBe(false);
    expect(readState(s + "x", "t1", "meta")).toBe(false);
    expect(readState("garbage", "t1", "meta")).toBe(false);
  });
  it("expires after ten minutes", async () => {
    const { makeState, readState } = await import("../../src/lib/social/oauth");
    const s = makeState("t1", "tiktok", 1_000_000);
    expect(readState(s, "t1", "tiktok", 1_000_000 + 9 * 60_000)).toBe(true);
    expect(readState(s, "t1", "tiktok", 1_000_000 + 11 * 60_000)).toBe(false);
  });
});
