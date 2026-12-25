import { EventEmitter } from "node:events";
import { writeFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ videoExists: true, ffmpegMissing: false, uploaded: [] as string[], removed: [] as string[][], updates: [] as Record<string, unknown>[] }));

// ffmpeg is replaced: it writes a small result file and succeeds.
vi.mock("node:child_process", () => ({
  spawn: (_cmd: string, args: string[]) => {
    const p = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
    setImmediate(() => { if (s.ffmpegMissing) return p.emit("error", new Error("spawn ENOENT")); writeFileSync(args.at(-1)!, "video"); p.emit("close", 0); });
    return p;
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob(["raw"]), error: null }),
        upload: async (path: string) => { s.uploaded.push(path); return { error: null }; },
        remove: async (paths: string[]) => { s.removed.push(paths); return { error: null }; },
      }),
    },
    from: () => ({
      update: (patch: Record<string, unknown>) => ({ eq: () => ({ select: async () => { s.updates.push(patch); return { data: s.videoExists ? [{ id: "v1" }] : [], error: null }; } }) }),
    }),
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://fake.test";
process.env.SUPABASE_SECRET_KEY = "key";

const row = {
  id: "v1", teacher_id: "t1", file_path: "t1/v1/raw.mp4", transcript: [{ w: "שלום", s: 0.2, e: 0.8 }], duration_seconds: 2,
  style: "clean" as const, end_name: null, end_city: null, end_phone: null, visuals: false,
};

describe("saving the edited video", () => {
  let render: (r: typeof row) => Promise<void>;
  beforeAll(async () => { ({ render } = await import("../../worker/edit-worker")); vi.spyOn(console, "log").mockImplementation(() => undefined); });
  beforeEach(() => { s.videoExists = true; s.ffmpegMissing = false; s.uploaded = []; s.removed = []; s.updates = []; });

  it("keeps the file and marks the video ready", async () => {
    await render(row);
    expect(s.uploaded).toEqual(["t1/v1/edited.mp4"]);
    expect(s.updates).toEqual([{ edited_path: "t1/v1/edited.mp4", status: "ready", error_code: null }]);
    expect(s.removed).toEqual([]);
  });

  it("when the teacher deleted the video during the edit, the new file is removed too", async () => {
    s.videoExists = false;
    await render(row);
    expect(s.uploaded).toEqual(["t1/v1/edited.mp4"]);
    expect(s.removed).toEqual([["t1/v1/edited.mp4"]]);
  });

  it("when ffmpeg cannot start, this video fails and the worker keeps running", async () => {
    s.ffmpegMissing = true;
    await expect(render(row)).rejects.toThrow("ffmpeg_failed");
    expect(s.uploaded).toEqual([]);
  });
});
