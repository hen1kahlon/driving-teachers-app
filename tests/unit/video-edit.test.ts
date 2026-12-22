import { describe, expect, it } from "vitest";
import { buildAss } from "../../src/lib/video/ass";
import { renderArgs } from "../../src/lib/video/ffmpeg";
import { emojiFor, groupWords, keepSegments, remapWords, totalLength, type Word } from "../../src/lib/video/words";

const W = (w: string, s: number, e: number): Word => ({ w, s, e });

describe("silence cutting", () => {
  const words = [W("שלום", 1, 1.4), W("לכולם", 1.5, 2), W("אני", 5, 5.3), W("חן", 5.4, 5.8)];
  it("cuts a long silence and keeps short pauses", () => {
    const segs = keepSegments(words, 10);
    expect(segs).toHaveLength(2);
    expect(segs[0].from).toBeCloseTo(0.88);
    expect(segs[1].from).toBeCloseTo(4.88);
  });
  it("moves the words onto the shorter timeline", () => {
    const segs = keepSegments(words, 10);
    const out = remapWords(words, segs);
    expect(out).toHaveLength(4);
    expect(out[2].s).toBeLessThan(words[2].s);
    expect(out[2].s).toBeGreaterThan(out[1].e);
    expect(totalLength(segs)).toBeLessThan(10);
  });
  it("no words means nothing to keep", () => {
    expect(keepSegments([], 10)).toEqual([]);
  });
  it("never goes outside the video", () => {
    const s = keepSegments([W("a", 0, 0.1), W("b", 9.9, 10)], 10);
    expect(s[0].from).toBe(0);
    expect(s[s.length - 1].to).toBe(10);
  });
});

describe("captions", () => {
  it("shows at most 4 words and breaks on pauses", () => {
    const ws = [W("א", 0, 0.2), W("ב", 0.25, 0.4), W("ג", 0.45, 0.6), W("ד", 0.65, 0.8), W("ה", 2, 2.2), W("ו", 2.25, 2.4)];
    const g = groupWords(ws);
    expect(g.every((x) => x.length >= 1 && x.length <= 4)).toBe(true);
    expect(g.at(-1)!.map((x) => x.w)).toEqual(["ה", "ו"]);
  });
  it("adds an emoji for a keyword", () => {
    expect(emojiFor("רוצה אופנוע חדש")).toBe("🏍️");
    expect(emojiFor("שלום לכולם")).toBe("");
  });
  it("builds an ASS file with a highlighted word and an end card", () => {
    const ass = buildAss([W("אופנוע", 0, 0.5), W("חדש", 0.6, 1)], 1.2, "clean", { name: "חן", city: "אשקלון", phone: "052-5453049" });
    expect(ass).toContain("[Events]");
    expect(ass).toMatch(/Dialogue: 0,0:00:00.00,.*\{\\c&H00D7FF&\}אופנוע/);
    expect(ass).toContain("חן\\Nאשקלון\\N052-5453049");
  });
  it("transcript text cannot inject ASS commands", () => {
    const ass = buildAss([W("{\\an8}hi\nthere", 0, 0.5)], 1, "clean", { name: "", city: "", phone: "" });
    expect(ass).not.toContain("{\\an8}");
    expect(ass.split("\n").filter((l) => l.startsWith("Dialogue")).length).toBe(1);
  });
  it("no end card when no details are given", () => {
    const ass = buildAss([W("a", 0, 0.5)], 1, "minimal", { name: "", city: "", phone: "" });
    expect(ass).not.toContain("Style: End\n");
    expect(ass).not.toMatch(/Dialogue: 1/);
  });
});

describe("ffmpeg plan", () => {
  it("cuts every kept part and ends with the output file", () => {
    const a = renderArgs("in.mp4", "c.ass", [{ from: 0, to: 2 }, { from: 5, to: 7 }], "out.mp4", "fonts");
    const f = a[a.indexOf("-filter_complex") + 1];
    expect(f).toContain("concat=n=2");
    expect(f).toContain("trim=start=5.000:end=7.000");
    expect(a.at(-1)).toBe("out.mp4");
  });
});
