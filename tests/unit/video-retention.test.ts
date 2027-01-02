import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EDITED_DAYS, goesAt, goesSoon, inUse, keepLines, lastDay, ORIGINAL_DAYS, POST_DAYS, removeExpiredVideos, type KeptVideo } from "@/lib/video/retention";
import { fakeRest } from "./fake-rest";

const now = Date.parse("2027-01-20T10:00:00Z");
const day = (n: number) => new Date(now + n * 86_400_000).toISOString();
const base: KeptVideo = { status: "ready", edited_path: "t/v/edited.mp4", raw_expires_at: "2027-02-19T22:00:00Z", raw_deleted_at: null, edited_expires_at: "2027-04-20T21:00:00Z" };
const post = (status: string) => ({ status });

describe("how long a video is kept", () => {
  it("the days in the text are the days in the database", () => {
    const sql = readFileSync("supabase/migrations/20261231000012_video_retention.sql", "utf8");
    // One more in the database: the moment is the midnight after the last full day.
    expect(new Set(sql.match(/interval '(\d+) days'\) at time zone/g))).toEqual(new Set([ORIGINAL_DAYS, EDITED_DAYS, POST_DAYS].map((n) => `interval '${n + 1} days') at time zone`)));
  });

  it("the date shown is the last full day, in winter and in summer time", () => {
    expect(lastDay("2027-02-19T22:00:00Z")).toBe("19.2.2027");
    expect(lastDay("2027-04-20T21:00:00Z")).toBe("20.4.2027");
  });

  it("a post that is waiting or unclear keeps the video", () => {
    for (const p of ["queued", "publishing", "unknown"]) expect(inUse([post(p)]), p).toBe(true);
    for (const p of ["cancelled", "published", "failed"]) expect(inUse([post(p)]), p).toBe(false);
    expect(goesAt(base, [post("queued")])).toBeNull();
    expect(goesAt(base, [post("published")])).toBe(base.edited_expires_at);
  });

  it("the reminder comes in the last week, by the file that matters", () => {
    expect(goesSoon({ ...base, raw_expires_at: day(3), edited_expires_at: day(60) }, [], now)).toBe(false);
    expect(goesSoon({ ...base, edited_expires_at: day(6) }, [], now)).toBe(true);
    expect(goesSoon({ ...base, edited_expires_at: day(8) }, [], now)).toBe(false);
    expect(goesSoon({ ...base, status: "transcript_ready", edited_path: null, raw_expires_at: day(6), edited_expires_at: null }, [], now)).toBe(true);
    expect(goesSoon({ ...base, status: "expired", edited_path: null, raw_expires_at: null, edited_expires_at: null }, [], now)).toBe(false);
  });

  it("tells the teacher what will happen, and never promises what is gone", () => {
    expect(keepLines(base, [])).toEqual(["הסרטון הערוך נשמר עד 20.4.2027. כדאי להוריד אותו לפני כן.", "אפשר לערוך מחדש עד 19.2.2027."]);
    expect(keepLines({ ...base, raw_expires_at: null, raw_deleted_at: day(-1) }, [])[1]).toContain("אי אפשר לערוך מחדש");
    expect(keepLines({ ...base, status: "approved" }, [post("queued")])).toEqual(["יש פרסום שעוד לא הסתיים, לכן הסרטון הערוך יישמר לפחות 14 יום אחריו."]);
    expect(keepLines({ ...base, status: "transcript_ready", edited_path: null, edited_expires_at: null }, [])).toEqual(["אם הסרטון לא ייערך עד 19.2.2027, הוא יימחק."]);
    expect(keepLines({ ...base, status: "rendering", raw_expires_at: null, edited_expires_at: null }, [])).toEqual([]);
    expect(keepLines({ ...base, status: "expired", edited_path: null, raw_expires_at: null, edited_expires_at: null }, [])[0]).toContain("נמחקו");
  });
});

describe("removing the files", () => {
  let list: string[], removed: string[][], storageDown: boolean;
  const db = () => ({
    rpc: async (name: string) => (name === "expire_videos" ? { data: 2, error: null } : { data: null, error: { message: "unknown" } }),
    from: (table: string) => {
      if (table !== "video_file_deletions") throw new Error(table);
      return {
        select: () => ({ order: () => ({ order: () => ({ limit: async (n: number) => ({ data: list.slice(0, n).map((path) => ({ path })), error: null }) }) }) }),
        delete: () => ({ in: async (_c: string, paths: string[]) => { list = list.filter((p) => !paths.includes(p)); return { error: null }; } }),
      };
    },
    storage: { from: () => ({ remove: async (paths: string[]) => { if (storageDown) return { error: { message: "down" } }; removed.push(paths); return { error: null }; } }) },
  }) as unknown as SupabaseClient;
  beforeEach(() => { list = []; removed = []; storageDown = false; });

  it("removes everything that waits, in small groups", async () => {
    list = Array.from({ length: 120 }, (_, i) => `t/${i}/raw.mp4`);
    expect(await removeExpiredVideos(db(), "teacher-videos")).toEqual({ videos: 2, files: 120 });
    expect(removed.map((r) => r.length)).toEqual([50, 50, 20]);
    expect(list).toEqual([]);
  });

  it("when storage is down the files stay on the list, and the next run removes them", async () => {
    list = ["t/1/raw.mp4"];
    storageDown = true;
    await expect(removeExpiredVideos(db(), "teacher-videos")).rejects.toThrow("expire_storage_failed");
    expect(list).toEqual(["t/1/raw.mp4"]);
    storageDown = false;
    expect(await removeExpiredVideos(db(), "teacher-videos")).toMatchObject({ files: 1 });
    expect(list).toEqual([]);
  });
});

const s = vi.hoisted(() => ({ service: null as unknown, client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/expenses/http", () => ({ teacherFromRequest: async () => ({ teacherId: "t1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => s.service, createClient: async () => s.client }));

describe("editing again needs the original file", () => {
  it("is refused once the original is gone, and works before that", async () => {
    const { moveStatus } = await import("@/lib/video/actions");
    const rows = [{ id: "gone", status: "ready", raw_deleted_at: day(-1) }, { id: "kept", status: "ready", raw_deleted_at: null }];
    s.service = fakeRest(rows).db;
    expect(await moveStatus("gone", ["ready"], "render_queued", {}, true)).toBe(false);
    expect(await moveStatus("kept", ["ready"], "render_queued", {}, true)).toBe(true);
    expect(await moveStatus("gone", ["ready"], "approved")).toBe(true);
    expect(rows.map((r) => r.status)).toEqual(["approved", "render_queued"]);
  });

  /** What the editor sends when the teacher presses the button: the words, and then the edit. */
  const editAgain = async (row: { id: string; status: string } & Record<string, unknown>) => {
    s.service = s.client = fakeRest([row]).db;
    const send = async (post: (r: NextRequest) => Promise<Response>, body: unknown) => (await post(new NextRequest("http://localhost:3000/videos/x", { method: "POST", body: JSON.stringify(body) }))).status;
    const { POST: words } = await import("@/app/videos/transcript/route");
    const { POST: render } = await import("@/app/videos/render/route");
    return [await send(words, { id: row.id, words: [{ w: "חדש", s: 0, e: 1 }] }), await send(render, { id: row.id, style: "clean" })];
  };
  const transcript = [{ w: "ישן", s: 0, e: 1 }];

  it.each(["transcript_ready", "ready", "failed"])("the button in the editor works for a video that is %s, with the fixed words", async (status) => {
    const row = { id: "v", status, transcript, raw_deleted_at: null };
    expect(await editAgain(row)).toEqual([200, 200]);
    expect(row).toMatchObject({ status: "render_queued", transcript: [{ w: "חדש", s: 0, e: 1 }] });
  });

  it("trying again keeps the choices of the teacher, and starts from the step that failed", async () => {
    const { POST } = await import("@/app/videos/render/route");
    const retry = async (row: { id: string; status: string } & Record<string, unknown>) => {
      s.service = s.client = fakeRest([row]).db;
      return (await POST(new NextRequest("http://localhost:3000/videos/render", { method: "POST", body: JSON.stringify({ id: row.id, retry: true }) }))).status;
    };
    const edited = { id: "v", status: "failed", transcript, style: "colorful", end_name: "מורה", raw_deleted_at: null, error_code: "ffmpeg_failed" };
    expect(await retry(edited)).toBe(200);
    expect(edited).toMatchObject({ status: "render_queued", style: "colorful", end_name: "מורה", error_code: null });
    const first = { id: "v", status: "failed", transcript: null, raw_deleted_at: null, error_code: "transcribe_busy" };
    expect(await retry(first)).toBe(200);
    expect(first).toMatchObject({ status: "uploaded", error_code: null });
    expect(await retry({ id: "v", status: "ready", transcript, raw_deleted_at: null })).toBe(409); // a finished video is not edited again by this button
  });

  it("an approved video, or one whose original is gone, does not change", async () => {
    for (const row of [{ id: "v", status: "approved", transcript, raw_deleted_at: null }, { id: "v", status: "ready", transcript, raw_deleted_at: day(-1) }]) {
      const before = structuredClone(row);
      expect(await editAgain(row)).toEqual([409, 409]);
      expect(row).toEqual(before);
    }
  });
});
