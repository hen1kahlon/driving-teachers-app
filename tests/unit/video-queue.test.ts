import { describe, expect, it } from "vitest";
import { claimNextVideo } from "@/lib/video/queue";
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
