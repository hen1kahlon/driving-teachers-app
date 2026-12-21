import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { evaluatePage } from "@/lib/expenses/checks";
import { createFixtureOcr, expectedToExtraction, loadScanSamples } from "@/lib/expenses/ocr/fixtures";
import {
  FULL_FRAME, detectQuad, enhance, flatSize, isConvex, paperUnevenness, quadArea, toGray, validQuad, warpGray, type Gray, type Quad,
} from "@/lib/scan/geometry";
import { allowedMonth, scanMonthChoices } from "@/lib/scan/month";
import { processScanPhoto } from "@/lib/scan/photo";

const DIR = path.join(process.cwd(), "tests", "fixtures", "expenses");
const CORNERS = JSON.parse(readFileSync(path.join(DIR, "scan-corners.json"), "utf8")) as Record<
  string,
  { corners: number[][]; expected: Record<string, unknown> }
>;
const SCANS = Object.keys(CORNERS);

type Photo = { bytes: Buffer; gray: Gray; truth: Quad };
const photos = new Map<string, Photo>();

beforeAll(async () => {
  for (const name of SCANS) {
    const bytes = readFileSync(path.join(DIR, name));
    const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const gray = toGray(data, info.width, info.height, info.channels);
    const truth = CORNERS[name].corners.map(([x, y]) => ({ x: x / info.width, y: y / info.height })) as Quad;
    photos.set(name, { bytes, gray, truth });
  }
}, 60_000);

describe("finding the receipt in the photo", () => {
  it.each(SCANS)("finds the four corners of %s within 2% of the photo", (name) => {
    const { gray, truth } = photos.get(name)!;
    const q = detectQuad(gray);
    expect(q).not.toBeNull();
    q!.forEach((p, i) => {
      expect(Math.abs(p.x - truth[i].x)).toBeLessThan(0.02);
      expect(Math.abs(p.y - truth[i].y)).toBeLessThan(0.02);
    });
    expect(validQuad(q)).toBe(true);
  });

  it("returns nothing for a photo with no page in it, so the teacher places the corners", () => {
    const flatGrey = { data: new Uint8Array(400 * 300).fill(128), width: 400, height: 300 };
    expect(detectQuad(flatGrey)).toBeNull();
  });

  it("rejects corners that cross, fall outside the photo, or cover almost nothing", () => {
    expect(validQuad(FULL_FRAME)).toBe(true);
    const crossed: Quad = [FULL_FRAME[0], FULL_FRAME[2], FULL_FRAME[1], FULL_FRAME[3]];
    expect(isConvex(crossed)).toBe(false);
    expect(validQuad(crossed)).toBe(false);
    expect(validQuad([{ x: -0.5, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toBe(false);
    expect(validQuad([{ x: 0.5, y: 0.5 }, { x: 0.52, y: 0.5 }, { x: 0.52, y: 0.52 }, { x: 0.5, y: 0.52 }])).toBe(false);
    expect(validQuad("[]")).toBe(false);
    expect(validQuad([{ x: "1", y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])).toBe(false);
    expect(quadArea(FULL_FRAME)).toBeCloseTo(0.81, 5);
  });
});

describe("straightening and cleaning", () => {
  it("keeps the receipt's proportions (a tall receipt stays tall)", () => {
    const { gray, truth } = photos.get(SCANS[0])!;
    const size = flatSize(truth, gray.width, gray.height, 1000);
    expect(Math.max(size.width, size.height)).toBe(1000);
    expect(size.height).toBeGreaterThan(size.width);
  });

  it.each(SCANS)("evens out the shadow on %s", (name) => {
    const { gray, truth } = photos.get(name)!;
    const flat = warpGray(gray, truth, flatSize(truth, gray.width, gray.height, 900));
    const before = paperUnevenness(flat);
    const after = paperUnevenness(enhance(flat));
    expect(after).toBeLessThan(before * 0.6);
  });

  it("the server keeps the page within the reading size and reports whether it found the corners", async () => {
    const { bytes, truth } = photos.get(SCANS[1])!;
    const auto = await processScanPhoto(bytes, null);
    expect(auto.detected).toBe(true);
    const byHand = await processScanPhoto(bytes, truth);
    expect(byHand.detected).toBe(false);
    for (const r of [auto, byHand]) {
      const meta = await sharp(r.jpeg).metadata();
      expect(meta.format).toBe("jpeg");
      expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(2000);
      expect(meta.height!).toBeGreaterThan(meta.width!);
    }
  });

  it("ignores corners that are not a sane shape and finds them itself", async () => {
    const { bytes } = photos.get(SCANS[0])!;
    const r = await processScanPhoto(bytes, [FULL_FRAME[0], FULL_FRAME[2], FULL_FRAME[1], FULL_FRAME[3]]);
    expect(r.detected).toBe(true);
  });
});

describe("the month chosen for a scan", () => {
  const now = new Date("2026-12-21T10:00:00Z");

  it("offers this month and the 23 before it, newest first", () => {
    const list = scanMonthChoices(now);
    expect(list).toHaveLength(24);
    expect(list[0]).toBe("2026-12");
    expect(list[1]).toBe("2026-11");
    expect(list[23]).toBe("2025-01");
  });

  it("accepts only those months", () => {
    expect(allowedMonth("2026-12", now)).toBe("2026-12-01");
    expect(allowedMonth("2025-01", now)).toBe("2025-01-01");
    expect(allowedMonth("2024-12", now)).toBeNull();
    expect(allowedMonth("2027-01", now)).toBeNull();
    expect(allowedMonth("2026-13", now)).toBeNull();
    expect(allowedMonth("2026-12-01", now)).toBeNull();
    expect(allowedMonth(null, now)).toBeNull();
  });

  it("uses Israel time at the turn of the month", () => {
    // 23:30 UTC on Nov 30 is already December 1st in Israel.
    expect(scanMonthChoices(new Date("2026-11-30T23:30:00Z"))[0]).toBe("2026-12");
  });

  it("a receipt with a date is filed by its date, not by the chosen month", () => {
    const data = expectedToExtraction(CORNERS[SCANS[0]].expected);
    const v = evaluatePage(data, { uploadedAt: now, now, fallbackMonth: "2026-10-01" });
    expect(v.month).toBe("2026-12-01");
  });

  it("a receipt with no readable date goes to the chosen month", () => {
    expect(evaluatePage(null, { uploadedAt: now, now, fallbackMonth: "2026-10-01" }).month).toBe("2026-10-01");
    const noDate = { ...expectedToExtraction(CORNERS[SCANS[0]].expected), date: null };
    const v = evaluatePage(noDate, { uploadedAt: now, now, fallbackMonth: "2026-10-01" });
    expect(v.month).toBe("2026-10-01");
    expect(v.flags).toContain("missing_date");
  });
});

describe("sample answers for scans (no API key needed)", () => {
  it("recognizes each sample scan, whether corners were found automatically or placed exactly", async () => {
    const ocr = createFixtureOcr(DIR);
    const samples = await loadScanSamples(DIR);
    for (const name of SCANS) {
      const { bytes, truth } = photos.get(name)!;
      const want = samples.find((s) => s.file === name)!.data;
      for (const corners of [null, truth]) {
        const r = await ocr.extract((await processScanPhoto(bytes, corners)).jpeg);
        expect(r.kind === "read" && r.data).toEqual(want);
      }
    }
  }, 60_000);

  it("a photo that is not a sample comes back unreadable", async () => {
    const ocr = createFixtureOcr(DIR);
    const { bytes } = photos.get(SCANS[0])!;
    const wrong: Quad = [{ x: 0, y: 0 }, { x: 0.3, y: 0 }, { x: 0.3, y: 0.3 }, { x: 0, y: 0.3 }];
    const r = await ocr.extract((await processScanPhoto(bytes, wrong)).jpeg);
    expect(r.kind === "read" && r.data.readable).toBe(false);
  }, 60_000);
});
