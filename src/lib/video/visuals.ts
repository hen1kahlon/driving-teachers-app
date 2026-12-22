// Decides where an illustration (road sign or situation animation) appears in the
// edited video, from the spoken words. Pure: no files, no drawing.
import type { Word } from "./words";

export type SignId = "stop" | "yield" | "no_entry" | "crosswalk" | `speed_${number}`;
export type SceneId = "crosswalk" | "intersection";
export type Visual = { kind: "sign"; id: SignId; start: number; end: number } | { kind: "scene"; id: SceneId; start: number; end: number };

export const SIGN_SECONDS = 3.5;
export const SCENE_SECONDS = 4;
export const MAX_VISUALS = 6;
export const SPEEDS = [30, 40, 50, 60, 70, 80, 90, 100, 110];

/** Hebrew word without punctuation and without a one-letter prefix (ה, ב, ל, ו, ש, מ, כ). */
const norm = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, "");
const strip = (w: string) => (/^[הבלושמכ]/.test(w) && w.length > 3 ? w.slice(1) : w);
// A word matches a keyword as it is, or without its one-letter prefix (ב+צומת, ה+מעבר).
const is = (tok: string, kw: string) => tok === kw || strip(tok) === kw;

type Rule = { phrase: string[]; visual: (words: string[]) => Omit<Visual, "start" | "end"> | null; seconds: number };

const RULES: Rule[] = [
  { phrase: ["תמרור", "עצור"], visual: () => ({ kind: "sign", id: "stop" }), seconds: SIGN_SECONDS },
  { phrase: ["עצור"], visual: () => ({ kind: "sign", id: "stop" }), seconds: SIGN_SECONDS },
  { phrase: ["זכות", "קדימה"], visual: () => ({ kind: "sign", id: "yield" }), seconds: SIGN_SECONDS },
  { phrase: ["תן", "זכות"], visual: () => ({ kind: "sign", id: "yield" }), seconds: SIGN_SECONDS },
  { phrase: ["אין", "כניסה"], visual: () => ({ kind: "sign", id: "no_entry" }), seconds: SIGN_SECONDS },
  { phrase: ["מעבר", "חציה"], visual: () => ({ kind: "scene", id: "crosswalk" }), seconds: SCENE_SECONDS },
  { phrase: ["הולכי", "רגל"], visual: () => ({ kind: "scene", id: "crosswalk" }), seconds: SCENE_SECONDS },
  { phrase: ["צומת"], visual: () => ({ kind: "scene", id: "intersection" }), seconds: SCENE_SECONDS },
  { phrase: ["הצטלבות"], visual: () => ({ kind: "scene", id: "intersection" }), seconds: SCENE_SECONDS },
];

/** "מהירות מותרת 50": the number after the word "מהירות" (within 4 words) if it is a real speed limit. */
function speedAt(words: string[], i: number): SignId | null {
  if (!is(words[i], "מהירות")) return null;
  for (let j = i + 1; j <= i + 4 && j < words.length; j++) {
    const n = Number(words[j]);
    if (SPEEDS.includes(n)) return `speed_${n}`;
  }
  return null;
}

export function planVisuals(words: Word[], contentLength: number): Visual[] {
  const toks = words.map((x) => norm(x.w));
  const found: Visual[] = [];
  for (let i = 0; i < toks.length; i++) {
    const sp = speedAt(toks, i);
    if (sp) {
      found.push({ kind: "sign", id: sp, start: words[i].s, end: words[i].s + SIGN_SECONDS });
      continue;
    }
    for (const r of RULES) {
      if (r.phrase.every((p, k) => toks[i + k] !== undefined && is(toks[i + k], p))) {
        const v = r.visual(toks);
        if (v) found.push({ ...v, start: words[i].s, end: words[i].s + r.seconds } as Visual);
        break;
      }
    }
  }
  // One at a time, never the same one twice in a row, capped; the first match in time order wins.
  const out: Visual[] = [];
  for (const v of found.sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && v.start < last.end) continue;
    if (last && last.kind === v.kind && last.id === v.id && v.start - last.end < 6) continue;
    if (v.start >= contentLength) continue;
    out.push({ ...v, end: Math.min(v.end, contentLength) });
    if (out.length >= MAX_VISUALS) break;
  }
  return out;
}
