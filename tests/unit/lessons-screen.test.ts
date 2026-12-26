import { existsSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILMS, stageOf, TOPICS } from "../../src/lib/video/lessons";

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
  it("an unknown stage in the address shows the first one", () => {
    expect(stageOf("ג")).toBe("ג");
    for (const x of [undefined, "ה", "toString", ["ב"]]) expect(stageOf(x)).toBe("א");
  });
});
