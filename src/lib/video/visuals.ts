// Decides where an illustration (road sign or situation animation) appears in the
// edited video, from the spoken words. Pure: no files, no drawing.
import type { Word } from "./words";

export type SignId = "stop" | "yield" | "no_entry" | "crosswalk" | `speed_${number}`;
export type SceneId = "crosswalk" | "intersection" | "stop" | "lane_change" | "roundabout" | "parallel_parking" | "traffic_light" | "distance"
  | "looking" | "keep_right" | "stop_side" | "junction_approach" | "turn_right" | "turn_left" | "u_turn" | "reverse_stop" | "reverse_turn" | "reverse_bay" | "leave_blocked";
export type Visual = { kind: "sign"; id: SignId; start: number; end: number } | { kind: "scene"; id: SceneId; start: number; end: number };

export const SIGN_SECONDS = 3.5;
/** How long each animation plays. The drawing in scenes.ts is timed to it. */
export const SCENE_SECONDS: Record<SceneId, number> = {
  crosswalk: 5.2, intersection: 4, stop: 5.2, lane_change: 7, roundabout: 6.1, parallel_parking: 7.2, traffic_light: 6, distance: 7.6,
  looking: 6.8, keep_right: 4.8, stop_side: 5.6, junction_approach: 5.4, turn_right: 5.6, turn_left: 5.5, u_turn: 6.2, reverse_stop: 5, reverse_turn: 5.8, reverse_bay: 6.6, leave_blocked: 5.7,
};
export const MAX_VISUALS = 6;
export const SPEEDS = [30, 40, 50, 60, 70, 80, 90, 100, 110];

/** Hebrew word without punctuation and without a one-letter prefix (ה, ב, ל, ו, ש, מ, כ). */
const norm = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, "");
// "לעצור" is the verb "to stop", not the stop sign, so it stays whole.
const strip = (w: string) => (/^[הבלושמכ]/.test(w) && w.length > 3 && w !== "לעצור" ? w.slice(1) : w);
// A word matches a keyword as it is, or without its one-letter prefix (ב+צומת, ה+מעבר).
const is = (tok: string, kw: string) => tok === kw || strip(tok) === kw;

type Rule = { phrase: string[]; visual: (words: string[]) => Omit<Visual, "start" | "end"> | null; seconds: number };

const scene = (id: SceneId, ...phrases: string[][]): Rule[] => phrases.map((phrase) => ({ phrase, visual: () => ({ kind: "scene", id }), seconds: SCENE_SECONDS[id] }));

const TURN = ["פונים", "לפנות", "פנייה", "פניה", "פניות"];

const RULES: Rule[] = [
  ...scene("stop", ["תמרור", "עצור"], ["עצירה", "מלאה"]),
  { phrase: ["עצור"], visual: () => ({ kind: "sign", id: "stop" }), seconds: SIGN_SECONDS },
  { phrase: ["זכות", "קדימה"], visual: () => ({ kind: "sign", id: "yield" }), seconds: SIGN_SECONDS },
  { phrase: ["תן", "זכות"], visual: () => ({ kind: "sign", id: "yield" }), seconds: SIGN_SECONDS },
  { phrase: ["אין", "כניסה"], visual: () => ({ kind: "sign", id: "no_entry" }), seconds: SIGN_SECONDS },
  // Transcription writes both חציה and חצייה.
  ...scene("crosswalk", ["מעבר", "חציה"], ["מעבר", "חצייה"], ["מעברי", "חציה"], ["מעברי", "חצייה"], ["הולכי", "רגל"]),
  ...scene("lane_change", ["מחליפים", "נתיב"], ["מחליף", "נתיב"], ["להחליף", "נתיב"], ["החלפת", "נתיב"], ["לעבור", "נתיב"], ["עוברים", "נתיב"], ["שטח", "המת"], ["שטח", "מת"]),
  ...scene("roundabout", ["כיכר"], ["מעגל", "תנועה"], ["מעגל", "התנועה"]),
  ...scene("parallel_parking", ...["חניה", "חנייה", "חונים", "חונה", "לחנות"].map((w) => [w, "במקביל"]), ["חניה", "מקבילה"], ["חנייה", "מקבילה"]),
  ...scene("traffic_light", ["רמזור"], ["אור", "אדום"]),
  ...scene("distance", ...["שומרים", "שומר", "שומרת", "לשמור", "שמירת", "שמרו"].flatMap((w) => [[w, "מרחק"], [w, "על", "מרחק"]]), ["מרחק", "בטוח"]),
  // The goals of the student card, stage B (lessons.ts).
  ...scene("looking", ["הרגלי", "הסתכלות"], ["מסתכלים", "רחוק"], ["להסתכל", "רחוק"]),
  ...scene("stop_side", ...["עצירה", "עוצרים", "לעצור"].flatMap((w) => [[w, "בצד"], [w, "בימין"]]), ["עצירה", "וחניה", "בימין"], ["עצירה", "וחנייה", "בימין"], ["חניה", "בימין"], ["חנייה", "בימין"]),
  ...scene("keep_right", ["ימין", "הכביש"], ["שומרים", "על", "ימין"], ["לשמור", "על", "ימין"]),
  ...scene("junction_approach", ...["מתקרבים", "התקרבות", "להתקרב"].flatMap((w) => [[w, "לצומת"], [w, "לצמתים"]])),
  ...scene("turn_right", ...TURN.map((w) => [w, "ימינה"])),
  ...scene("turn_left", ...TURN.map((w) => [w, "שמאלה"])),
  ...scene("u_turn", ["פרסה"]),
  ...scene("reverse_stop", ["עצירת", "מטרה", "בנסיעה", "לאחור"]),
  ...scene("reverse_turn", ["הפניות", "הרכב", "בנסיעה", "לאחור"], ["פונים", "לאחור"], ["פנייה", "לאחור"], ["פניה", "לאחור"]),
  ...scene("reverse_bay", ...["חניה", "חנייה"].flatMap((w) => [[w, "בנסיעה", "לאחור"], [w, "לאחור"], [w, "ברוורס"]])),
  ...scene("leave_blocked", ["מקום", "חסום"]),
  ...scene("intersection", ["צומת"], ["הצטלבות"]),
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
