import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { LESSONS } from "../../src/lib/video/lessons";
import { drawScene, SCENE_SIZE, SCENE_STAGES } from "../../src/lib/video/scenes";
import { signSvg } from "../../src/lib/video/signs";
import { planVisuals, SCENE_SECONDS, type SceneId } from "../../src/lib/video/visuals";
import type { Word } from "../../src/lib/video/words";

const seq = (text: string, start = 0): Word[] => text.split(" ").map((w, i) => ({ w, s: start + i * 0.5, e: start + i * 0.5 + 0.4 }));

describe("planVisuals", () => {
  it("shows how to stop when the stop sign or a full stop is spoken", () => {
    expect(planVisuals(seq("בתמרור עצור חייבים לעצור"), 30)).toMatchObject([{ kind: "scene", id: "stop", start: 0 }]);
    expect(planVisuals(seq("לא לעצור עצירה מלאה בתמרור עצור"), 30)).toMatchObject([{ kind: "scene", id: "stop", start: 1 }]);
    expect(planVisuals(seq("מופיע עצור בדרך"), 30)[0]).toMatchObject({ kind: "sign", id: "stop" });
  });
  it("the verb to stop is not the stop sign", () => {
    expect(planVisuals(seq("אפשר לעצור כאן"), 30)).toEqual([]);
  });
  it("shows a lane change, and a crossing in both spellings", () => {
    expect(planVisuals(seq("לפני שמחליפים נתיב"), 30)[0]).toMatchObject({ kind: "scene", id: "lane_change" });
    expect(planVisuals(seq("בודקים את השטח המת"), 30)[0]).toMatchObject({ kind: "scene", id: "lane_change" });
    expect(planVisuals(seq("ליד מעבר חצייה."), 30)[0]).toMatchObject({ kind: "scene", id: "crosswalk" });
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

describe("more situations", () => {
  const idOf = (text: string) => planVisuals(seq(text), 30)[0]?.id;
  it("roundabout, parking, traffic light and distance", () => {
    for (const x of ["נכנסים לכיכר בזהירות", "בכיכר, מאטים", "מעגל תנועה"]) expect(idOf(x)).toBe("roundabout");
    for (const x of ["חניה במקביל", "איך לחנות במקביל", "בחנייה מקבילה"]) expect(idOf(x)).toBe("parallel_parking");
    for (const x of ["הרמזור מתחלף", "עוצרים באור אדום"]) expect(idOf(x)).toBe("traffic_light");
    for (const x of ["שומרים מרחק", "חשוב לשמור על מרחק", "שמירת מרחק"]) expect(idOf(x)).toBe("distance");
  });
  it("understands words that start with when, and, that", () => {
    const said: [string, SceneId][] = [
      ["כשפונים שמאלה נותנים זכות", "turn_left"], ["כשעוקפים אותנו לא מאיצים", "being_overtaken"], ["כשנוסעים לאחור", "reverse_straight"],
      ["וכשנוסעים בירידה", "downhill_start"], ["כשמתקרבים לצומת", "junction_approach"], ["כשהרמזור אדום", "traffic_light"], ["תמיד נוסעים בצד ימין", "keep_right"],
    ];
    for (const [text, id] of said) expect(idOf(text), text).toBe(id);
    for (const x of ["צריך להאט ולעצור", "כשהיינו שם"]) expect(idOf(x), x).toBeUndefined();
  });
  it("the name of every goal of the card shows its own animation", () => {
    expect(LESSONS).toHaveLength(49);
    expect(new Set(LESSONS.map((l) => l.scene)).size).toBe(49);
    for (const l of LESSONS) expect(idOf(l.title), l.title).toBe(l.scene);
  });
  it("every animation has captions inside its time", () => {
    for (const [id, stages] of Object.entries(SCENE_STAGES) as [SceneId, [number, string][]][]) {
      expect(stages.length, id).toBeGreaterThan(1);
      expect(stages[0][0]).toBe(0);
      stages.forEach(([at], i) => expect(at, id).toBeLessThan((stages[i + 1]?.[0] ?? SCENE_SECONDS[id]) - 0.4));
    }
  });
  it("things that only a motorcycle has show the motorcycle, and the rest stays with the car", () => {
    const said: [string, SceneId][] = [["חובשים קסדה לפני הכול", "m_protection"], ["רכיבה בשמיניות", "m_eight"], ["בהילוך ראשון משחררים לאט", "m_first_gear"], ["כשמרכיבים נוסע", "m_pillion"], ["מסלול מפותל", "m_slalom"], ["כביש מפותל", "mountain"], ["פונים ימינה", "turn_right"]];
    for (const [text, id] of said) expect(idOf(text), text).toBe(id);
  });
  it("other uses of the same words show nothing", () => {
    for (const x of ["החניה מלאה", "מרחק הליכה מהבית", "אור יום"]) expect(idOf(x)).toBeUndefined();
  });
});

describe("scenes", () => {
  it("every animation is drawn, and fades in and out", () => {
    const canvas = createCanvas(SCENE_SIZE, SCENE_SIZE), ctx = canvas.getContext("2d");
    const middle = () => ctx.getImageData(SCENE_SIZE / 2, SCENE_SIZE / 2, 1, 1).data[3];
    for (const [id, seconds] of Object.entries(SCENE_SECONDS) as [SceneId, number][]) {
      drawScene(ctx, id, 0, seconds);
      expect(middle()).toBe(0);
      drawScene(ctx, id, seconds / 2, seconds);
      expect(middle()).toBe(255);
      expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(0); // round corners
      drawScene(ctx, id, seconds, seconds);
      expect(middle()).toBe(0);
    }
  });
});

describe("signs", () => {
  it("every sign is valid svg", () => {
    for (const id of ["stop", "yield", "no_entry", "crosswalk", "speed_50", "speed_100"] as const) expect(signSvg(id)).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });
});
