import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { post } from "@/lib/post";
import { sendFile } from "@/lib/video/send-file";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("a screen never waits for ever", () => {
  it("no answer from the server ends as null", async () => {
    vi.stubGlobal("fetch", (_: string, init: RequestInit) => new Promise((_ok, no) => init.signal!.addEventListener("abort", () => no(new Error("aborted")))));
    expect(await post("/x", { a: 1 }, 20)).toBeNull();
  });
  it("no reception ends as null, and an answer comes back as it is", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    expect(await post("/x")).toBeNull();
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 402 }));
    expect((await post("/x", {}))?.status).toBe(402);
  });
  it("a form is sent as a form, so the browser sets its own type", async () => {
    let sent: RequestInit = {};
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => { sent = init; return new Response("{}"); });
    await post("/x", new FormData());
    expect(sent.headers).not.toHaveProperty("content-type");
    expect(sent.body).toBeInstanceOf(FormData);
  });
  it("no screen calls fetch by itself", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(d, f.name)) : f.name.endsWith(".tsx") ? [join(d, f.name)] : []));
    expect(files("src").filter((f) => /\bfetch\(/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});

describe("sending a video", () => {
  class FakeXhr {
    static last: FakeXhr;
    status = 0; upload: { onprogress?: (e: { loaded: number; total: number }) => void } = {};
    onload?: () => void; onerror?: () => void; onabort?: () => void;
    constructor() { FakeXhr.last = this; }
    open() {} setRequestHeader() {} send() {}
    abort() { this.onabort?.(); }
  }
  const start = () => {
    vi.useFakeTimers(); vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const seen: number[] = [], end = sendFile("https://x", {} as File, (p) => seen.push(p));
    return { seen, end, x: FakeXhr.last };
  };
  it("a connection that stops moving ends the upload", async () => {
    const { end, x } = start();
    x.upload.onprogress!({ loaded: 10, total: 100 });
    vi.advanceTimersByTime(60_001);
    expect(await end).toBe(false);
  });
  it("a slow upload that keeps moving is not stopped, and shows how much was sent", async () => {
    const { seen, end, x } = start();
    for (const loaded of [10, 40, 70, 100]) { vi.advanceTimersByTime(50_000); x.upload.onprogress!({ loaded, total: 100 }); }
    vi.advanceTimersByTime(200_000); // the storage puts the file together
    x.status = 200; x.onload!();
    expect(await end).toBe(true);
    expect(seen).toEqual([10, 40, 70, 99]);
  });
});
