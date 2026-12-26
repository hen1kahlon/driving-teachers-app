import { beforeAll, describe, expect, it } from "vitest";
import { publishFacebook, publishInstagram, publishTikTok, publishYouTube, PublishError, refusalReason, type PublishInput } from "../../src/lib/social/adapters";
import { postErrorText } from "../../src/lib/social/platforms";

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
/** TikTok's answer to "what may this account do", which must be asked before every post. */
const creator = (levels = ["PUBLIC_TO_EVERYONE", "SELF_ONLY"]) => ok({ data: { privacy_level_options: levels }, error: { code: "ok" } });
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
    const { f, calls } = mock([creator(), ok({ data: { publish_id: "TT1", upload_url: "https://up/tt" } }), new Response(null, { status: 201 })]);
    expect(await publishTikTok(base(f))).toEqual({ externalPostId: "TT1" });
    expect(calls[0].url).toContain("/creator_info/query/");
    expect(JSON.parse(String(calls[1].init!.body)).post_info).toEqual({ title: "שלום", privacy_level: "PUBLIC_TO_EVERYONE", brand_content_toggle: false, brand_organic_toggle: false });
    expect((calls[2].init!.headers as Record<string, string>)["content-range"]).toBe("bytes 0-24/25");
  });
  it("tiktok: a 25 MB file goes as 2 chunks, the last one folds in the remainder", async () => {
    const size = 25 * 1024 * 1024;
    const { f, calls } = mock([creator(), ok({ data: { publish_id: "TT2", upload_url: "https://up/tt" } }), new Response(null, { status: 206 }), new Response(null, { status: 201 })]);
    expect(await publishTikTok({ ...base(f), fetchBytes: async () => new Uint8Array(size) })).toEqual({ externalPostId: "TT2" });
    expect(JSON.parse(String(calls[1].init!.body)).source_info.total_chunk_count).toBe(2);
    const ten = 10 * 1024 * 1024;
    expect((calls[2].init!.headers as Record<string, string>)["content-range"]).toBe(`bytes 0-${ten - 1}/${size}`);
    expect((calls[3].init!.headers as Record<string, string>)["content-range"]).toBe(`bytes ${ten}-${size - 1}/${size}`);
  });
  it("tiktok chunk boundaries: 5 MB, 12 MB and 20 MB", async () => {
    const MB = 1024 * 1024;
    for (const [mb, chunks] of [[5, 1], [12, 1], [20, 2]] as const) {
      const answers = [creator(), ok({ data: { publish_id: "T", upload_url: "https://up/tt" } }), ...Array.from({ length: chunks - 1 }, () => new Response(null, { status: 206 })), new Response(null, { status: 201 })];
      const { f, calls } = mock(answers);
      await publishTikTok({ ...base(f), fetchBytes: async () => new Uint8Array(mb * MB) });
      expect(JSON.parse(String(calls[1].init!.body)).source_info.total_chunk_count).toBe(chunks);
      expect(calls).toHaveLength(chunks + 2);
      expect((calls[chunks + 1].init!.headers as Record<string, string>)["content-range"]).toMatch(new RegExp(`-${mb * MB - 1}/${mb * MB}$`));
    }
  });
  it("a network refusal becomes a short code", async () => {
    const { f } = mock([ok({}, {}, 401)]);
    await expect(publishFacebook(base(f))).rejects.toBeInstanceOf(PublishError);
    const { f: f2 } = mock([ok({}, {}, 403)]);
    await expect(publishFacebook(base(f2))).rejects.toMatchObject({ code: "fb_start_403" });
  });
});

describe("why a network refused", () => {
  const google = (reason: string) => ({ error: { code: 403, errors: [{ reason }] } });
  it("a full quota does not ask the teacher to connect again, an ended login does", () => {
    expect(refusalReason(google("quotaExceeded"))).toBe("rate_limited");
    expect(refusalReason(google("insufficientPermissions"))).toBe("needs_reconnect");
    expect(refusalReason({ error: { code: 190 } })).toBe("needs_reconnect"); // Meta, sent with HTTP 400
    expect(refusalReason({ error: { code: 4 } })).toBe("rate_limited");
    expect(refusalReason({ error: { code: 100 } })).toBeNull();
    expect(refusalReason({ error: { code: "access_token_invalid" } })).toBe("needs_reconnect");
    expect(refusalReason({ error: { code: "unaudited_client_can_only_post_to_private_accounts" } })).toBe("tt_not_audited");
    expect(refusalReason({})).toBeNull();
  });
  it("tiktok: a private account stops before anything is uploaded", async () => {
    const { f, calls } = mock([creator(["FOLLOWER_OF_CREATOR", "SELF_ONLY"])]);
    await expect(publishTikTok(base(f))).rejects.toMatchObject({ code: "tt_private_account", ambiguous: false });
    expect(calls).toHaveLength(1);
  });
  it("youtube: the signs it refuses are taken out, and an emoji is not cut in half", async () => {
    const { f, calls } = mock([new Response(null, { status: 200, headers: { location: "https://up/yt" } }), ok({ id: "Y" })]);
    await publishYouTube({ ...base(f), caption: `<b>${"א".repeat(88)}😀 סוף` });
    const { snippet } = JSON.parse(String(calls[0].init!.body));
    expect(snippet.title + snippet.description).not.toMatch(/[<>]/);
    expect(snippet.title).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(snippet.title.length).toBeLessThanOrEqual(100);
  });
  it("each reason has words the teacher understands", () => {
    for (const c of ["rate_limited", "no_channel", "tt_private_account", "tt_not_audited", "tt_banned", "no_video_file"]) expect(postErrorText(c)).not.toContain("קוד תקלה");
    expect(postErrorText("yt_init_403")).toContain("קוד תקלה");
  });
});

describe("ambiguous failures: the post may already be live", () => {
  const boom = (async () => { throw new Error("socket hang up"); }) as unknown as typeof fetch;
  it("instagram: no answer or a 5xx on the publish step is ambiguous; before it, it is not", async () => {
    const seq = (last: Response | "throw") => {
      const answers: (Response | "throw")[] = [ok({ id: "C1" }), ok({ status_code: "FINISHED" }), last];
      return (async () => { const a = answers.shift(); if (a === "throw" || !a) throw new Error("net"); return a; }) as unknown as typeof fetch;
    };
    await expect(publishInstagram(base(seq("throw")))).rejects.toMatchObject({ code: "ig_publish_network", ambiguous: true });
    await expect(publishInstagram(base(seq(ok({}, {}, 502))))).rejects.toMatchObject({ code: "ig_publish_502", ambiguous: true });
    await expect(publishInstagram(base(seq(ok({}, {}, 400))))).rejects.toMatchObject({ code: "ig_publish_400", ambiguous: false });
    for (const st of [408, 409, 429]) await expect(publishInstagram(base(seq(ok({}, {}, st))))).rejects.toMatchObject({ code: `ig_publish_${st}`, ambiguous: true });
    await expect(publishInstagram(base(boom))).rejects.toMatchObject({ code: "network", ambiguous: false });
    const { f } = mock([ok({}, {}, 500)]);
    await expect(publishInstagram(base(f))).rejects.toMatchObject({ code: "ig_container_500", ambiguous: false });
  });
  it("youtube upload and the last tiktok chunk: 5xx or no answer is ambiguous, a 4xx is not", async () => {
    const yt = (r: Response) => mock([new Response(null, { status: 200, headers: { location: "https://up/yt" } }), r]).f;
    await expect(publishYouTube(base(yt(ok({}, {}, 503))))).rejects.toMatchObject({ ambiguous: true });
    await expect(publishYouTube(base(yt(ok({}, {}, 403))))).rejects.toMatchObject({ ambiguous: false });
    const tt = (r: Response) => mock([creator(), ok({ data: { publish_id: "T", upload_url: "https://up/tt" } }), r]).f;
    await expect(publishTikTok(base(tt(new Response(null, { status: 500 }))))).rejects.toMatchObject({ code: "tt_upload_500", ambiguous: true });
    await expect(publishTikTok(base(tt(new Response(null, { status: 400 }))))).rejects.toMatchObject({ ambiguous: false });
  });
  it("facebook finish: 5xx is ambiguous, the start is not", async () => {
    const { f } = mock([ok({ video_id: "V", upload_url: "https://up/fb" }), ok({}), ok({}, {}, 500)]);
    await expect(publishFacebook(base(f))).rejects.toMatchObject({ code: "fb_finish_500", ambiguous: true });
    const { f: f2 } = mock([ok({}, {}, 500)]);
    await expect(publishFacebook(base(f2))).rejects.toMatchObject({ code: "fb_start_500", ambiguous: false });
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

import { validPostLink } from "../../src/lib/social/postlink";
describe("post link check", () => {
  it("accepts https links on the network's own domains only", () => {
    expect(validPostLink("instagram", "https://www.instagram.com/reel/abc/")).toBe(true);
    expect(validPostLink("youtube", "https://youtu.be/abc")).toBe(true);
    expect(validPostLink("tiktok", "https://www.tiktok.com/@x/video/1")).toBe(true);
    expect(validPostLink("facebook", "https://fb.watch/abc")).toBe(true);
  });
  it("refuses http, other networks, look-alikes, internal addresses, ports and login parts", () => {
    expect(validPostLink("instagram", "http://instagram.com/p/1")).toBe(false);
    expect(validPostLink("instagram", "https://www.tiktok.com/x")).toBe(false);
    expect(validPostLink("instagram", "https://instagram.com.evil.example/p/1")).toBe(false);
    expect(validPostLink("instagram", "https://notinstagram.com/p/1")).toBe(false);
    expect(validPostLink("youtube", "https://localhost/x")).toBe(false);
    expect(validPostLink("youtube", "https://127.0.0.1/x")).toBe(false);
    expect(validPostLink("youtube", "https://youtube.com:8443/x")).toBe(false);
    expect(validPostLink("youtube", "https://user:pw@youtube.com/x")).toBe(false);
    expect(validPostLink("youtube", "javascript:alert(1)")).toBe(false);
    expect(validPostLink("other", "https://youtube.com/x")).toBe(false);
  });
});
