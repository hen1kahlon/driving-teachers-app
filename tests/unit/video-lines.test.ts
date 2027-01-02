import { describe, expect, it } from "vitest";
import { checkWords, lineText, retime, timeAfterCuts, toLines } from "../../src/lib/video/lines";
import { canRetry, supportCode, workErrorText } from "../../src/lib/video/rules";
import { videoTitle } from "../../src/lib/video/title";
import { keepSegments, type Word } from "../../src/lib/video/words";

const W = (w: string, s: number, e: number): Word => ({ w, s, e });
/** Two sentences with a long silence between them, which the edit cuts out. */
const words = [W("היום", 0.5, 0.9), W("נלמד", 1, 1.4), W("לחנות.", 1.5, 2), W("קודם", 5, 5.4), W("בודקים", 5.5, 6), W("מראות", 6.1, 6.6)];

describe("the transcript as lines", () => {
  it("a line ends with the sentence, a pause, or ten words", () => {
    expect(toLines(words).map(lineText)).toEqual(["היום נלמד לחנות.", "קודם בודקים מראות"]);
    const long = Array.from({ length: 23 }, (_, i) => W("מילה", i * 0.3, i * 0.3 + 0.25));
    expect(toLines(long).map((l) => l.length)).toEqual([10, 10, 3]);
    expect(toLines([])).toEqual([]);
  });

  it("a fixed word keeps the time it had", () => {
    expect(retime(words.slice(0, 3), "היום  נלמד לחניה. ")).toEqual([words[0], words[1], W("לחניה.", 1.5, 2)]);
  });

  it("one word that became two shares its time, and the others do not move", () => {
    const out = retime(words.slice(0, 3), "היום נלמד איך לחנות.");
    expect(out.map((x) => x.w)).toEqual(["היום", "נלמד", "איך", "לחנות."]);
    expect(out[0]).toEqual(words[0]);
    expect(out[3]).toEqual(words[2]);
    expect(out[1].s).toBe(1);
    expect(out[2].e).toBe(1.4);
  });

  it("an empty line is not a change", () => {
    expect(retime(words.slice(0, 3), "   ")).toEqual(words.slice(0, 3));
  });

  it("whatever is typed, the cuts of the video stay and the server accepts it", () => {
    for (const text of ["היום", "לחנות.", "נלמד", "אז היום נלמד לחנות.", "היום נלמד לחנות. עכשיו", "משהו אחר לגמרי עם הרבה מילים", "א ב", "היום לחנות."]) {
      const out = [...retime(words.slice(0, 3), text), ...words.slice(3)];
      expect(keepSegments(out, 8), text).toEqual(keepSegments(words, 8));
      expect(checkWords(out, words, 8), text).toEqual(out);
      for (const x of out) expect(x.e).toBeGreaterThanOrEqual(x.s);
    }
  });

  it("the server refuses what would change the video or is not a word", () => {
    for (const bad of [null, [], ["היום"], [W("היום", 0.5, 0.9)], words.map((x) => ({ ...x, s: x.s + 1, e: x.e + 1 })), [{ ...words[0], w: " " }, ...words.slice(1)], [{ ...words[0], w: "שתי מילים" }, ...words.slice(1)], [{ ...words[0], s: NaN }, ...words.slice(1)], [{ ...words[0], w: "א".repeat(41) }, ...words.slice(1)]]) {
      expect(checkWords(bad, words, 8)).toBeNull();
    }
  });

  it("a moment of the original is found in the edited video", () => {
    const cuts = [{ from: 0, to: 2 }, { from: 5, to: 7 }];
    expect([1, 3, 5, 6, 9].map((t) => timeAfterCuts(t, cuts))).toEqual([1, 2, 2, 3, 4]);
  });
});

describe("the name of a video", () => {
  it("a file name of a camera becomes the day of the upload", () => {
    for (const name of ["", null, "IMG_1234", "VID-20270102-WA0003", "20270102_101500", "WhatsApp Video 2027-01-02 at 10.15.00", "PXL_20270102_101500", "3f2b8c1e-1111-4222-8333-444455556666"]) {
      expect(videoTitle(name, "2026-12-31T22:30:00Z"), String(name)).toBe("סרטון מ-1.1.2027 בשעה 00:30");
    }
  });
  it("a real name stays", () => {
    expect(videoTitle("חניה_במקביל", "2026-12-31T22:30:00Z")).toBe("חניה במקביל");
    expect(videoTitle("Parking lesson 3", "2026-12-31T22:30:00Z")).toBe("Parking lesson 3");
  });
});

describe("why a video failed", () => {
  it("always has a reason in words, and a code only for support", () => {
    for (const code of ["download_failed", "ffmpeg_failed", "no_audio", "plan_limit_minutes"]) expect(supportCode(code)).toBeNull();
    expect(workErrorText("transcribe_no_key")).toContain("התמלול");
    expect(workErrorText("something_new")).not.toMatch(/[a-z]/);
    expect(supportCode("something_new")).toBe("something_new");
  });
  it("trying again is offered only when it can help", () => {
    const v = { status: "failed", error_code: "ffmpeg_failed", raw_deleted_at: null };
    expect(canRetry(v)).toBe(true);
    for (const no of [{ status: "ready" }, { error_code: "no_audio" }, { raw_deleted_at: "2026-12-01" }]) expect(canRetry({ ...v, ...no })).toBe(false);
  });
});
