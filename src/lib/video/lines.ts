// The transcript as the teacher edits it: short lines of text. Every word keeps a time, because the captions and the cuts need it.
import { keepSegments, type Segment, type Word } from "./words";

export const MAX_WORD = 40;
const MAX_LINE_WORDS = 10;
/** Shorter than the silence that is cut out (MAX_GAP), so a cut never falls inside a line and editing text never moves it. */
const LINE_PAUSE = 0.5;

export function toLines(words: Word[]): Word[][] {
  const lines: Word[][] = [];
  let cur: Word[] = [];
  for (const x of words) {
    const prev = cur[cur.length - 1];
    if (prev && (/[.?!]$/.test(prev.w) || x.s - prev.e > LINE_PAUSE || cur.length >= MAX_LINE_WORDS || (cur.length >= 6 && /,$/.test(prev.w)))) {
      lines.push(cur);
      cur = [];
    }
    cur.push(x);
  }
  if (cur.length) lines.push(cur);
  return lines;
}

export const lineText = (line: Word[]) => line.map((x) => x.w).join(" ");

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Words that share a stretch of time, by their length. */
function spread(words: string[], from: number, to: number): Word[] {
  const total = words.reduce((n, w) => n + w.length + 1, 0);
  let at = from;
  return words.map((w, i) => {
    const s = at;
    at = i === words.length - 1 ? to : round(at + ((to - from) * (w.length + 1)) / total);
    return { w, s, e: at };
  });
}

/**
 * The words of a line after its text was changed. What did not change keeps its time, and the new part takes the time
 * of what it replaced. The line starts and ends when it did before. An empty line is not a change.
 */
export function retime(line: Word[], text: string): Word[] {
  const next = text.split(/\s+/).filter(Boolean).map((w) => w.slice(0, MAX_WORD));
  if (!next.length || !line.length) return line;
  if (next.length === line.length) return line.map((x, i) => ({ ...x, w: next[i] }));
  const shorter = Math.min(next.length, line.length);
  let a = 0, b = 0;
  while (a < shorter && next[a] === line[a].w) a++;
  while (b < shorter - a && next[next.length - 1 - b] === line[line.length - 1 - b].w) b++;
  // Words were only added: they share the time of the word next to them.
  if (a + b === line.length) { if (a) a--; else b--; }
  const before = line.slice(0, a), after = line.slice(line.length - b), old = line.slice(a, line.length - b), fresh = next.slice(a, next.length - b);
  const from = old[0].s, to = Math.max(...old.map((x) => x.e));
  // Words were only removed: the word next to them covers their time, so nothing is cut out of the video.
  if (!fresh.length) {
    if (before.length) before[before.length - 1] = { ...before[before.length - 1], e: to };
    else after[0] = { ...after[0], s: from };
  }
  return [...before, ...spread(fresh, from, to), ...after];
}

const near = (x: number, y: number) => Math.abs(x - y) < 0.01;

/** What the server accepts from the screen: clean words, with times that leave the cuts of the video exactly as they are. */
export function checkWords(input: unknown, stored: Word[], duration: number): Word[] | null {
  if (!Array.isArray(input) || !input.length || input.length > stored.length * 3 + 200) return null;
  const words: Word[] = [];
  for (const x of input as Partial<Word>[]) {
    if (typeof x?.w !== "string" || !x.w.trim() || x.w.length > MAX_WORD || /[\s\u0000-\u001f]/.test(x.w.trim())) return null;
    if (typeof x.s !== "number" || typeof x.e !== "number" || !Number.isFinite(x.s) || !Number.isFinite(x.e) || x.s < 0 || x.e < x.s) return null;
    words.push({ w: x.w.trim(), s: x.s, e: x.e });
  }
  const was = keepSegments(stored, duration), now = keepSegments(words, duration);
  if (was.length !== now.length || was.some((s, i) => !near(s.from, now[i].from) || !near(s.to, now[i].to))) return null;
  return words;
}

/** Where a moment of the original is in the edited video, after the silences were cut out. */
export function timeAfterCuts(t: number, segs: Segment[]): number {
  let passed = 0;
  for (const s of segs) {
    if (t < s.to) return passed + Math.max(0, t - s.from);
    passed += s.to - s.from;
  }
  return passed;
}
