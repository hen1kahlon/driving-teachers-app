import { describe, expect, it } from "vitest";
import { signSvg } from "../../src/lib/video/signs";
import { planVisuals } from "../../src/lib/video/visuals";
import type { Word } from "../../src/lib/video/words";

const seq = (text: string, start = 0): Word[] => text.split(" ").map((w, i) => ({ w, s: start + i * 0.5, e: start + i * 0.5 + 0.4 }));

describe("planVisuals", () => {
  it("shows a stop sign when the sign is spoken", () => {
    const v = planVisuals(seq("בתמרור עצור חייבים לעצור"), 30);
    expect(v[0]).toMatchObject({ kind: "sign", id: "stop" });
  });
  it("finds phrases, with a Hebrew prefix", () => {
    expect(planVisuals(seq("יש לתת זכות קדימה"), 30)[0]).toMatchObject({ id: "yield" });
    expect(planVisuals(seq("לפני המעבר חציה מאטים"), 30)[0]).toMatchObject({ kind: "scene", id: "crosswalk" });
    expect(planVisuals(seq("בצומת נזהרים"), 30)[0]).toMatchObject({ kind: "scene", id: "intersection" });
  });
  it("speed limit needs a real speed", () => {
    expect(planVisuals(seq("מהירות מותרת 50 בעיר"), 30)[0]).toMatchObject({ id: "speed_50" });
    expect(planVisuals(seq("מהירות מותרת 55 בעיר"), 30)).toEqual([]);
  });
  it("one at a time, not repeated right away, and inside the video", () => {
    const words = [...seq("צומת", 0), ...seq("מעבר חציה", 1), ...seq("צומת", 2), ...seq("צומת", 60)];
    const v = planVisuals(words, 30);
    expect(v.map((x) => x.id)).toEqual(["intersection"]);
    for (let i = 1; i < v.length; i++) expect(v[i].start).toBeGreaterThanOrEqual(v[i - 1].end);
  });
  it("cuts the last one at the end of the video and caps the count", () => {
    expect(planVisuals(seq("עצור", 9), 10)[0].end).toBe(10);
    const many: Word[] = [];
    for (let i = 0; i < 20; i++) many.push(...seq(i % 2 ? "עצור" : "צומת", i * 10));
    expect(planVisuals(many, 400).length).toBeLessThanOrEqual(6);
  });
  it("nothing for ordinary speech", () => {
    expect(planVisuals(seq("שלום לכולם ברוכים הבאים"), 30)).toEqual([]);
  });
});

describe("signs", () => {
  it("every sign is valid svg", () => {
    for (const id of ["stop", "yield", "no_entry", "crosswalk", "speed_50", "speed_100"] as const) expect(signSvg(id)).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });
});
