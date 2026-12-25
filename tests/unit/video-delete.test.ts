import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const s = vi.hoisted(() => ({ row: null as { file_path: string; edited_path: string | null } | null, removed: [] as string[][], rowDeleted: false, storageError: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/expenses/http", () => ({ teacherFromRequest: async () => ({ teacherId: "t1" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: s.row }) }) }),
      delete: () => ({ eq: async () => { s.rowDeleted = true; return { error: null }; } }),
    }),
  }),
  createServiceClient: () => ({ storage: { from: () => ({ remove: async (paths: string[]) => { s.removed.push(paths); return { error: s.storageError }; } }) } }),
}));

const del = async () => {
  const { POST } = await import("@/app/videos/delete/route");
  return POST(new NextRequest("http://localhost:3000/videos/delete", { method: "POST", body: JSON.stringify({ id: "v1" }) }));
};

describe("deleting a video", () => {
  beforeEach(() => { s.row = null; s.removed = []; s.rowDeleted = false; s.storageError = null; });

  it("removes the original and the edited file", async () => {
    s.row = { file_path: "t1/v1/raw.mp4", edited_path: "t1/v1/edited.mp4" };
    expect((await del()).status).toBe(200);
    expect(s.removed).toEqual([["t1/v1/raw.mp4", "t1/v1/edited.mp4"]]);
    expect(s.rowDeleted).toBe(true);
  });

  it("a video that was never edited has one file", async () => {
    s.row = { file_path: "t1/v1/raw.mp4", edited_path: null };
    expect((await del()).status).toBe(200);
    expect(s.removed).toEqual([["t1/v1/raw.mp4"]]);
  });

  it("never touches a file in another teacher's folder", async () => {
    s.row = { file_path: "t2/v9/raw.mp4", edited_path: "t1/v1/edited.mp4" };
    expect((await del()).status).toBe(200);
    expect(s.removed).toEqual([["t1/v1/edited.mp4"]]);
  });

  it("if the files cannot be removed the video stays, so the teacher can try again", async () => {
    s.row = { file_path: "t1/v1/raw.mp4", edited_path: "t1/v1/edited.mp4" };
    s.storageError = { message: "down" };
    expect((await del()).status).toBe(500);
    expect(s.rowDeleted).toBe(false);
  });
});
