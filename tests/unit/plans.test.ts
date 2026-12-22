import { describe, expect, it } from "vitest";
import { checkMinutes, checkPosts, minutesLeft, monthStart, postsLeft } from "../../src/lib/plans/rules";

const limit = { editMinutes: 30, posts: 10 };

describe("package limits", () => {
  it("allows a video while minutes remain", () => {
    expect(checkMinutes(limit, { editSeconds: 600, posts: 0 })).toBeNull();
    expect(checkMinutes(limit, { editSeconds: 600, posts: 0 }, 600)).toBeNull();
  });
  it("blocks when the month is used up, or the video would go over", () => {
    expect(checkMinutes(limit, { editSeconds: 1800, posts: 0 })).toBe("plan_limit_minutes");
    expect(checkMinutes(limit, { editSeconds: 1700, posts: 0 }, 200)).toBe("plan_limit_minutes");
  });
  it("a package with zero minutes blocks editing", () => {
    expect(checkMinutes({ editMinutes: 0, posts: 0 }, { editSeconds: 0, posts: 0 })).toBe("plan_limit_minutes");
  });
  it("counts posts, including several accounts at once", () => {
    expect(checkPosts(limit, { editSeconds: 0, posts: 8 }, 2)).toBeNull();
    expect(checkPosts(limit, { editSeconds: 0, posts: 8 }, 3)).toBe("plan_limit_posts");
  });
  it("shows what is left, never below zero", () => {
    expect(minutesLeft(limit, { editSeconds: 90, posts: 0 })).toBe(28);
    expect(minutesLeft(limit, { editSeconds: 99999, posts: 0 })).toBe(0);
    expect(postsLeft(limit, { editSeconds: 0, posts: 12 })).toBe(0);
  });
  it("the month starts at midnight Israel time on the 1st", () => {
    expect(monthStart(new Date("2026-12-23T10:00:00Z")).toISOString()).toBe("2026-11-30T22:00:00.000Z"); // winter, UTC+2
    expect(monthStart(new Date("2026-07-15T10:00:00Z")).toISOString()).toBe("2026-06-30T21:00:00.000Z"); // summer, UTC+3
  });
});
