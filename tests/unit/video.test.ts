import { describe, expect, it } from "vitest";
import { checkVideoRequest, MAX_VIDEO_BYTES } from "../../src/lib/video/rules";

describe("video upload rules", () => {
  it("accepts mp4/mov/webm and cleans the title", () => {
    const r = checkVideoRequest("ריל ראשון.mp4", 1000, "video/mp4");
    expect(r).toMatchObject({ ok: true, title: "ריל ראשון", size: 1000 });
    expect(checkVideoRequest("a.mov", 5, "video/quicktime").ok).toBe(true);
  });
  it("refuses other types, empty and oversized files", () => {
    expect(checkVideoRequest("a.exe", 5, "application/x-msdownload")).toEqual({ ok: false, code: "bad_type" });
    expect(checkVideoRequest("a.mp4", 0, "video/mp4")).toEqual({ ok: false, code: "empty" });
    expect(checkVideoRequest("a.mp4", "abc", "video/mp4")).toEqual({ ok: false, code: "empty" });
    expect(checkVideoRequest("a.mp4", MAX_VIDEO_BYTES + 1, "video/mp4")).toEqual({ ok: false, code: "too_large" });
  });
  it("limits the title length", () => {
    const r = checkVideoRequest("x".repeat(300) + ".mp4", 5, "video/mp4");
    expect(r.ok && r.title.length).toBe(120);
  });
});
