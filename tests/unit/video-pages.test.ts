import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/** The two video screens, rendered with invented rows: what the teacher is told about deletion. */
const s = vi.hoisted(() => ({ list: [] as unknown[], error: null as unknown, video: null as unknown, posts: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); }, notFound: () => { throw new Error("not_found"); }, useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/TestBanner", () => ({ TestBanner: () => null }));
vi.mock("@/lib/expenses/view", () => ({ signedInTeacher: async () => "t1", fmtDay: (d: string) => d }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const many = table === "videos" ? { data: s.list, error: s.error } : { data: table === "video_posts" ? s.posts : [], error: null };
      const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(many).then(ok), maybeSingle: async () => ({ data: table === "videos" ? s.video : null }) };
      for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
      return q;
    },
  }),
}));

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const video = { id: "v1", title: "שיעור", style: "clean", status: "ready", size_bytes: 1048576, created_at: day(-80), visuals: true, duration_seconds: 2, transcript: [{ w: "שלום", s: 0.5, e: 1 }], end_name: null, end_city: null, end_phone: null, error_code: null, edited_path: "t1/v1/edited.mp4", raw_expires_at: null, raw_deleted_at: null as string | null, edited_expires_at: day(3) as string | null, video_posts: [] as unknown[] };
const list = async () => renderToStaticMarkup(await (await import("@/app/videos/page")).default());
const one = async () => renderToStaticMarkup(await (await import("@/app/videos/[id]/page")).default({ params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }) }));

describe("video screens", () => {
  it("the list explains the rule and warns only about a video in its last week", async () => {
    s.list = [video, { ...video, id: "v2", edited_expires_at: day(40) }, { ...video, id: "v3", video_posts: [{ status: "queued" }] }];
    const html = await list();
    expect(html).toContain("הקובץ המקורי נשמר 30 יום והסרטון הערוך 90 יום");
    expect(html.match(/הסרטון יימחק אחרי/g)).toHaveLength(1);
  });

  it("the upload date is the day in Israel, also after midnight", async () => {
    s.list = [{ ...video, created_at: "2026-12-25T22:30:00+00:00" }];
    const html = await list();
    expect(html).toContain("2026-12-26");
    expect(html).not.toContain("2026-12-25");
  });

  it("a video in the queue is not described as being worked on", async () => {
    s.video = { ...video, status: "uploaded", edited_path: null, transcript: null };
    expect(await one()).toContain("העבודה עליו עוד לא התחילה");
    s.video = { ...video, status: "rendering", edited_path: null };
    expect(await one()).toContain("העבודה מתבצעת ברקע");
  });

  it("a list that could not be read is an error, not \"no videos yet\"", async () => {
    s.error = { message: "down" };
    await expect(list()).rejects.toThrow("videos_read_failed");
    s.error = null;
  });

  it("with the original: editing again is offered. Without it: the video can still be watched and approved", async () => {
    s.video = { ...video, raw_expires_at: day(5) };
    expect(await one()).toMatch(/אפשר לערוך מחדש עד[\s\S]*עריכה מחדש<\/button>/);
    s.video = { ...video, raw_deleted_at: day(-1) };
    const html = await one();
    expect(html).toContain("הקובץ המקורי כבר נמחק");
    expect(html).not.toContain("עריכה מחדש</button>");
    expect(html).toContain("אישור הסרטון");
    expect(html).toContain("הורדה");
  });

  it("a second edit that failed: the first one can still be watched and downloaded, but not approved", async () => {
    s.video = { ...video, status: "failed", raw_expires_at: day(5) };
    const html = await one();
    for (const there of ["<video", "הורדה", "זו העריכה הקודמת", "עריכת הסרטון"]) expect(html).toContain(there);
    expect(html).not.toContain("אישור הסרטון");
  });

  it("after everything is deleted: the page says so and offers nothing that cannot work", async () => {
    s.video = { ...video, status: "expired", transcript: null, edited_path: null, raw_deleted_at: day(-60), edited_expires_at: null };
    s.posts = [{ id: "p1", account_id: "a1", scheduled_at: day(-80), status: "published", error_code: null }];
    const html = await one();
    expect(html).toContain("הקבצים של הסרטון נמחקו");
    for (const gone of ["<video", "הורדה", "אישור הסרטון", "עריכה מחדש</button>", "עריכת הסרטון"]) expect(html).not.toContain(gone);
    expect(html).toContain("שיעור"); // the title and the history of posts stay
  });
});
