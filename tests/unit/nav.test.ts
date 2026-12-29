import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AREAS, areaOf } from "@/lib/nav";
import { daysLeft } from "@/lib/plans/trial";

const app = path.resolve(import.meta.dirname, "../../src/app");
const pages = readdirSync(app, { recursive: true })
  .map((f) => String(f).replaceAll("\\", "/"))
  .filter((f) => path.basename(f) === "page.tsx")
  .map((f) => (f === "page.tsx" ? "/" : `/${path.dirname(f)}`));
const NO_BAR = /^\/$|^\/(accept|admin|login|onboarding|suspended|privacy|terms|l)(\/|$)/;

describe("the bottom bar", () => {
  it("shows on every screen of a teacher, and on no other", () => {
    expect(pages.length).toBeGreaterThan(30);
    for (const p of pages) expect([p, areaOf(p) !== null]).toEqual([p, !NO_BAR.test(p)]);
  });
  it("leads only to screens that exist", () => {
    for (const a of AREAS) for (const href of [a.href, ...a.tiles.map((t) => t.href)]) expect(pages).toContain(href);
  });
  it("does not mix up addresses that start the same", () => {
    expect(areaOf("/lessons/stop")?.key).toBe("lesson");
    expect(areaOf("/leads")?.key).toBe("marketing");
    expect(areaOf("/l/0123456789")).toBeNull();
    expect(areaOf("/menu")).toBeNull();
  });
});

it("counts the days of the trial", () => {
  const now = Date.parse("2026-12-28T10:00:00Z");
  expect(daysLeft("2026-12-29T09:00:00Z", now)).toBe(1);
  expect(daysLeft("2026-12-27T09:00:00Z", now)).toBe(0);
});
