import { existsSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILMS, MOTO_LESSONS, placeOf, stageOf, TOPICS, vehicleOf } from "../../src/lib/video/lessons";
import { NARRATION, pace, PAUSE } from "../../src/lib/video/narration";
import { SCENE_STAGES } from "../../src/lib/video/scenes";
import { SCENE_SECONDS } from "../../src/lib/video/visuals";
import { joinWav, readWav } from "../../worker/voice";

const DIR = "public/lesson-films";

describe("lessons screen", () => {
  it("every goal has its film, small enough for a phone, and no film is left over", () => {
    for (const l of FILMS) {
      const file = `${DIR}/${l.scene}.mp4`;
      expect(existsSync(file), `${l.title}: run npm run lessons:site`).toBe(true);
      expect(statSync(file).size, l.title).toBeGreaterThan(5_000);
      expect(statSync(file).size, l.title).toBeLessThan(1_000_000);
    }
    expect(readdirSync(DIR)).toHaveLength(FILMS.length);
  });
  it("the page of the teaching aids shows every animation once", () => {
    const shown = TOPICS.flatMap((t) => t.scenes);
    expect([...shown].sort()).toEqual(FILMS.map((f) => f.scene).sort());
  });
  it("the card of the motorcycle has 43 goals in one count, each with its own animation", () => {
    expect(MOTO_LESSONS.map((l) => l.n)).toEqual(Array.from({ length: 43 }, (_, i) => i + 1));
    expect(new Set(MOTO_LESSONS.map((l) => l.scene)).size).toBe(43);
    expect(["א", "ב", "ג", "ד"].map((s) => MOTO_LESSONS.filter((l) => l.stage === s).length)).toEqual([18, 8, 9, 8]);
    expect(placeOf("moto", MOTO_LESSONS[18])).toBe("אופנוע · שלב ב: הדרך · משימה 19");
    expect([vehicleOf("moto"), vehicleOf("x"), vehicleOf(undefined)]).toEqual(["moto", "car", "car"]);
  });
  it("every stage of every animation has its spoken sentence", () => {
    for (const { scene } of FILMS) {
      expect(NARRATION[scene]?.length, scene).toBe(SCENE_STAGES[scene].length);
      for (const words of NARRATION[scene]) expect(words.trim().length, scene).toBeGreaterThan(8);
    }
  });
  it("the animation waits for the voice, never runs faster, and ends at its end", () => {
    const p = pace(SCENE_STAGES.stop, SCENE_SECONDS.stop, [3, 0.5, 1]);
    expect(p.starts).toEqual([0, 3 + PAUSE, 3 + PAUSE + 2.4].map((x) => expect.closeTo(x, 5)));
    expect(p.sceneTime(p.starts[1])).toBeCloseTo(1.5, 5);
    expect(p.sceneTime(p.total)).toBeCloseTo(SCENE_SECONDS.stop, 5);
    for (let t = 0.1; t <= p.total; t += 0.1) expect(p.sceneTime(t) - p.sceneTime(t - 0.1)).toBeLessThanOrEqual(0.1001);
  });
  it("puts every recorded sentence at its place", () => {
    const tone = { rate: 1000, samples: new Int16Array(500).fill(9000) };
    const both = joinWav([tone, tone], [0, 2], 3), back = readWav(both);
    expect(both.length).toBe(44 + 6000);
    expect(both.readInt16LE(44 + 200 * 2)).toBe(9000);
    expect(both.readInt16LE(44 + 1000 * 2)).toBe(0);
    expect(both.readInt16LE(44 + 2200 * 2)).toBe(9000);
    expect(back.samples.length).toBe(2649 + 40 - 110); // the silence before and after is cut
    expect(() => readWav(Buffer.from("not a sound file"))).toThrow("voice_format");
  });
  it("an unknown stage in the address shows the first one", () => {
    expect(stageOf("ג")).toBe("ג");
    for (const x of [undefined, "ה", "toString", ["ב"]]) expect(stageOf(x)).toBe("א");
  });
});
