import { afterEach, describe, expect, it, vi } from "vitest";
import { claimNextVideo, failLostJobs, withHeartbeat } from "@/lib/video/queue";
import { fakeRest } from "./fake-rest";

const video = (id: string, status: string, minute: number) => ({ id, status, updated_at: `2026-12-25T10:${String(minute).padStart(2, "0")}:00Z` });
const claim = (db: ReturnType<typeof fakeRest>["db"]) => claimNextVideo<{ id: string }>(db, "uploaded", "transcribing", "id");

describe("the editing queue takes one video at a time", () => {
  it("three videos wait: one is taken and the other two keep waiting", async () => {
    const rows = [video("a", "uploaded", 3), video("b", "uploaded", 1), video("c", "uploaded", 2)];
    const { db } = fakeRest(rows);
    expect(await claim(db)).toMatchObject({ id: "b" }); // the one that waited longest
    expect(rows.map((r) => r.status)).toEqual(["uploaded", "transcribing", "uploaded"]);
  });

  it("every waiting video gets its turn, and then there is nothing left", async () => {
    const { db } = fakeRest([video("a", "uploaded", 3), video("b", "uploaded", 1), video("c", "uploaded", 2)]);
    const order = [];
    for (let i = 0; i < 4; i++) order.push((await claim(db))?.id ?? null);
    expect(order).toEqual(["b", "c", "a", null]);
  });

  it("videos in other states are not touched", async () => {
    const rows = [video("a", "ready", 1), video("b", "render_queued", 2)];
    const { db } = fakeRest(rows);
    expect(await claim(db)).toBeNull();
    expect(rows.map((r) => r.status)).toEqual(["ready", "render_queued"]);
  });

  it("when another worker takes the video first, the next one is taken instead", async () => {
    const rows = [video("a", "uploaded", 1), video("b", "uploaded", 2)];
    // Between our read (request 1) and our update (request 2), the other worker takes "a".
    const { db } = fakeRest(rows, { onRequest: (_m, n) => { if (n === 2) rows[0].status = "transcribing"; } });
    expect(await claim(db)).toMatchObject({ id: "b" });
  });

  it("a database failure is reported, not taken for an empty queue", async () => {
    await expect(claim(fakeRest([video("a", "uploaded", 1)], { fail: (m) => m === "GET" }).db)).rejects.toThrow("queue_read_failed");
    await expect(claim(fakeRest([video("a", "uploaded", 1)], { fail: (m) => m === "PATCH" }).db)).rejects.toThrow("queue_claim_failed");
  });
});

describe("a video whose worker stopped in the middle", () => {
  afterEach(() => { vi.useRealTimers(); });
  const now = Date.parse("2026-12-25T10:40:00Z");

  it("is released after 15 minutes without a sign of life, and the minutes go back", async () => {
    const rows = [video("lost1", "transcribing", 10), video("lost2", "rendering", 20), video("alive", "rendering", 39), video("waiting", "uploaded", 1), video("done", "ready", 1)];
    const { db, rpcs } = fakeRest(rows);
    expect(await failLostJobs(db, now)).toBe(2);
    expect(rows.map((r) => r.status)).toEqual(["failed", "failed", "rendering", "uploaded", "ready"]);
    expect(rows[0]).toMatchObject({ error_code: "interrupted" });
    expect(rpcs).toEqual(["lost1", "lost2"].map((id) => ({ name: "refund_video_minutes", args: { p_video: id } })));
  });

  it("nothing is lost: nothing changes", async () => {
    const { db, rpcs } = fakeRest([video("alive", "rendering", 39)]);
    expect(await failLostJobs(db, now)).toBe(0);
    expect(rpcs).toEqual([]);
  });

  it("a long edit keeps giving signs of life, and stops when the job ends", async () => {
    vi.useFakeTimers();
    const { db, requests } = fakeRest([video("a", "rendering", 1)]);
    let finish!: (v: string) => void;
    const job = withHeartbeat(db, "a", "rendering", () => new Promise<string>((r) => { finish = r; }));
    await vi.advanceTimersByTimeAsync(3 * 60_000 + 1000);
    expect(requests).toHaveLength(3);
    for (const r of requests) expect(r.url.search).toContain("id=eq.a&status=eq.rendering");
    finish("done");
    expect(await job).toBe("done");
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(requests).toHaveLength(3);
  });

  it("a late sign of life does not undo a finished edit, and a failed job still stops the signs", async () => {
    vi.useFakeTimers();
    const rows = [video("a", "rendering", 1)];
    const { db, requests } = fakeRest(rows);
    const job = withHeartbeat(db, "a", "rendering", async () => {
      rows[0].status = "ready";
      await new Promise((r) => setTimeout(r, 61_000));
      throw new Error("ffmpeg_failed");
    });
    const failed = expect(job).rejects.toThrow("ffmpeg_failed");
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await failed;
    expect(requests).toHaveLength(1);
    expect(rows[0].status).toBe("ready");
  });
});
