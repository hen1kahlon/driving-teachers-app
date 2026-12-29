// Decides where an illustration (road sign or situation animation) appears in the
// edited video, from the spoken words. Pure: no files, no drawing.
import type { Word } from "./words";

export type SignId = "stop" | "yield" | "no_entry" | "crosswalk" | `speed_${number}`;
/** The goals of the student card for a motorcycle, in its order (lessons.ts). */
export type MotoId = "m_protection" | "m_dashboard" | "m_check" | "m_sit" | "m_stand" | "m_start" | "m_first_gear" | "m_park" | "m_clutch" | "m_target_stop" | "m_turns" | "m_stop_in_turn" | "m_swerve" | "m_slalom" | "m_eight" | "m_pillion" | "m_slopes" | "m_gears_stop"
  | "m_looking" | "m_keep_right" | "m_lane_change" | "m_stop_side" | "m_junction_approach" | "m_turn_right" | "m_turn_left" | "m_u_turn"
  | "m_speed" | "m_distance" | "m_being_overtaken" | "m_overtaking" | "m_give_way_road" | "m_intersection" | "m_priority_signs" | "m_traffic_light" | "m_crosswalk"
  | "m_highway" | "m_skid" | "m_sudden_danger" | "m_shoulder" | "m_mountain" | "m_emergency_vehicle" | "m_railway" | "m_night";
export type SceneId = MotoId | "crosswalk" | "intersection" | "stop" | "priority_signs" | "lane_change" | "roundabout" | "parallel_parking" | "traffic_light" | "distance"
  | "looking" | "keep_right" | "stop_side" | "junction_approach" | "turn_right" | "turn_left" | "u_turn" | "reverse_stop" | "reverse_turn" | "reverse_bay" | "leave_blocked"
  | "enter_exit" | "controls" | "safety_systems" | "dashboard" | "seating" | "engine_start" | "move_off" | "slow_stop" | "secure_car" | "steer_straight" | "steer_turn" | "manual_gear" | "creep" | "target_stop" | "downhill_start" | "no_handbrake_start" | "uphill_start" | "reverse_straight"
  | "speed" | "being_overtaken" | "overtaking" | "give_way_road" | "curb_marks" | "highway" | "sudden_danger" | "shoulder" | "shoulder_emergency" | "mountain" | "skid" | "emergency_vehicle" | "railway" | "night";
export type Visual = { kind: "sign"; id: SignId; start: number; end: number } | { kind: "scene"; id: SceneId; start: number; end: number };

export const SIGN_SECONDS = 3.5;
/** How long each animation plays. The drawing in scenes.ts is timed to it. */
export const SCENE_SECONDS: Record<SceneId, number> = {
  crosswalk: 5.2, intersection: 4, stop: 5.2, priority_signs: 9.8, lane_change: 7, roundabout: 6.1, parallel_parking: 7.2, traffic_light: 6, distance: 7.6,
  looking: 6.8, keep_right: 4.8, stop_side: 8.2, junction_approach: 5.4, turn_right: 5.6, turn_left: 5.5, u_turn: 6.2, reverse_stop: 5, reverse_turn: 5.8, reverse_bay: 6.6, leave_blocked: 5.7,
  enter_exit: 7, controls: 6.6, safety_systems: 6.6, dashboard: 6.6, seating: 7.8, engine_start: 6.2, move_off: 7.2, slow_stop: 6.4, secure_car: 6, steer_straight: 5.6, steer_turn: 5.2, manual_gear: 6.8, creep: 5.8, target_stop: 4.8, downhill_start: 6.8, no_handbrake_start: 5.4, uphill_start: 6.8, reverse_straight: 5.2,
  speed: 6.6, being_overtaken: 5.4, overtaking: 6.8, give_way_road: 5.9, curb_marks: 7.6, highway: 6.8, sudden_danger: 5.2, shoulder: 6.7, shoulder_emergency: 6.8, mountain: 5.8, skid: 6.2, emergency_vehicle: 6.8, railway: 6.6, night: 6.8,
  m_protection: 8.5, m_dashboard: 7, m_check: 8, m_sit: 7, m_stand: 8, m_start: 7, m_first_gear: 9, m_park: 8.6, m_clutch: 7.6, m_target_stop: 5.6, m_turns: 7, m_stop_in_turn: 7, m_swerve: 7.4, m_slalom: 6.8, m_eight: 7.6, m_pillion: 8.4, m_slopes: 8.4, m_gears_stop: 8,
  m_looking: 7.2, m_keep_right: 4.8, m_lane_change: 7, m_stop_side: 8.2, m_junction_approach: 5.4, m_turn_right: 5.6, m_turn_left: 5.5, m_u_turn: 6.2,
  m_speed: 6.6, m_distance: 7.6, m_being_overtaken: 5.4, m_overtaking: 6.8, m_give_way_road: 5.9, m_intersection: 4, m_priority_signs: 9.8, m_traffic_light: 6, m_crosswalk: 5.2,
  m_highway: 6.8, m_skid: 7.2, m_sudden_danger: 5.2, m_shoulder: 6.7, m_mountain: 5.8, m_emergency_vehicle: 6.8, m_railway: 6.6, m_night: 6.8,
};
export const MAX_VISUALS = 6;
export const SPEEDS = [30, 40, 50, 60, 70, 80, 90, 100, 110];

/** Hebrew word without punctuation. */
const norm = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, "");
/** What Hebrew adds to the start of a word: "and", then "when / that / from", then "the / in / to / as" (ב+צומת, כש+פונים, ו+כש+ה+רמזור). */
const PREFIX = /^ו?(לכש|מש|כש|ש)?[הבלמכ]?$/;
// "לעצור" is the verb "to stop", not the stop sign, so nothing is taken off it, also in "ולעצור".
const is = (tok: string, kw: string) =>
  tok === kw || (kw.length > 2 && tok.endsWith(kw) && PREFIX.test(tok.slice(0, -kw.length)) && !(kw === "עצור" && tok.endsWith("לעצור")));

type Rule = { phrase: string[]; visual: (words: string[]) => Omit<Visual, "start" | "end"> | null; seconds: number };

const scene = (id: SceneId, ...phrases: string[][]): Rule[] => phrases.map((phrase) => ({ phrase, visual: () => ({ kind: "scene", id }), seconds: SCENE_SECONDS[id] }));

const TURN = ["פונים", "לפנות", "פנייה", "פניה", "פניות"];

const RULES: Rule[] = [
  // Things that only a motorcycle has. Everything else keeps the animation of the car.
  ...scene("m_protection", ["קסדה"], ["מיגון", "הרוכב"], ["ציוד", "מגן"]),
  ...scene("m_sit", ["אחיזת", "הכידון"], ["תנוחת", "רכיבה"]),
  ...scene("m_stand", ["רגלית", "הצד"], ["רגלית", "צד"], ["רגלית", "אמצעית"]),
  ...scene("m_first_gear", ["הילוך", "ראשון"]),
  ...scene("m_clutch", ["בעזרת", "המצמד"], ["עבודה", "עם", "מצמד"], ["עבודת", "מצמד"]),
  ...scene("m_swerve", ["התחמקות", "ממכשול"], ["רכיבה", "ביד", "אחת"]),
  ...scene("m_slalom", ["מסלול", "מפותל"], ["סלאלום"]),
  ...scene("m_eight", ["שמיניות"], ["שמינייה"]),
  ...scene("m_pillion", ["מרכיבים", "נוסע"], ["להרכיב", "נוסע"], ["הרכבת", "נוסע"]),

  // The goals of the student card (lessons.ts). First, because they are longer than the general phrases below.
  ...scene("intersection", ["מתן", "זכות", "קדימה", "בצומת", "שאינו"]),
  ...scene("traffic_light", ["מתן", "זכות", "קדימה", "בצומת", "מרומזר"]),
  ...scene("priority_signs", ["מתן", "זכות", "קדימה", "בצומת"]),
  ...scene("give_way_road", ["מתן", "זכות", "קדימה", "בדרך"], ["זכות", "קדימה", "בדרך"], ["מכשול", "בדרך"], ["מכשול", "בכביש"]),
  ...scene("enter_exit", ["כניסה", "ויציאה", "מהרכב"], ["נכנסים", "לרכב"], ["יוצאים", "מהרכב"]),
  ...scene("controls", ["מערכות", "תפעול"], ["מערכות", "התפעול"]),
  ...scene("safety_systems", ["מערכות", "בטיחות"], ["מערכות", "הבטיחות"], ["חגורת", "בטיחות"], ["חגורת", "הבטיחות"], ["כרית", "אוויר"], ["כריות", "אוויר"]),
  ...scene("dashboard", ["מערכות", "הבקרה"], ["לוח", "המחוונים"], ["לוח", "מחוונים"], ["נורת", "אזהרה"], ["נורות", "אזהרה"]),
  ...scene("seating", ["ישיבה", "נכונה"], ["תנוחת", "ישיבה"], ["תנוחת", "נהיגה"]),
  ...scene("engine_start", ["התנעת", "מנוע"], ["התנעת", "המנוע"], ["מתניעים"], ["להתניע"]),
  ...scene("downhill_start", ["תחילת", "נסיעה", "במורד"], ["נוסעים", "בירידה"], ["זינוק", "בירידה"]),
  ...scene("uphill_start", ["תחילת", "נסיעה", "במעלה"], ["זינוק", "בעלייה"], ["זינוק", "בעליה"], ["מתחילים", "בעלייה"]),
  ...scene("no_handbrake_start", ["תחילת", "נסיעה", "ללא"]),
  ...scene("move_off", ["תחילת", "נסיעה"], ["מתחילים", "לנסוע"], ["מתחילים", "בנסיעה"]),
  ...scene("slow_stop", ["האטה", "ועצירה"], ["מאטים", "ועוצרים"]),
  ...scene("secure_car", ["אבטחת", "הרכב"], ["הדממת", "המנוע"], ["מדוממים", "מנוע"], ["מדוממים", "את", "המנוע"]),
  ...scene("steer_straight", ["היגוי", "בקו", "ישר"]),
  ...scene("steer_turn", ["היגוי", "בהפניות"], ["סיבוב", "הגה"], ["סיבוב", "ההגה"]),
  ...scene("manual_gear", ["שימוש", "ידני"], ["הילוך", "נמוך"], ["מצב", "ידני"]),
  ...scene("creep", ["נסיעה", "במהירות", "נמוכה"], ["זחילה"]),
  ...scene("reverse_stop", ["עצירת", "מטרה", "בנסיעה", "לאחור"]),
  ...scene("target_stop", ["עצירת", "מטרה"]),
  ...scene("reverse_straight", ["נסיעה", "לאחור"], ["נוסעים", "לאחור"], ["רוורס"]),
  ...scene("speed", ["מהירות", "הנסיעה"], ["מהירות", "נסיעה"]),
  ...scene("being_overtaken", ["רכב", "שנעקף"], ["עוקפים", "אותנו"], ["עוקף", "אותנו"], ["עוקפים", "אותך"]),
  ...scene("overtaking", ["עקיפת", "רכב"], ["עוקפים", "רכב"], ["לעקוף"], ["עקיפה"]),
  ...scene("curb_marks", ["חנייה", "בהתאם"], ["חניה", "בהתאם"], ["אדום", "לבן"], ["כחול", "לבן"]),
  ...scene("highway", ["דרכים", "שאינן", "עירוניות"], ["דרך", "שאינה", "עירונית"], ["דרך", "בינעירונית"], ["כביש", "בינעירוני"], ["כביש", "בין", "עירוני"], ["דרך", "בין", "עירונית"]),
  ...scene("sudden_danger", ["סכנה", "פתאומית"], ["בלימת", "חירום"]),
  ...scene("shoulder_emergency", ["ירידת", "חירום"]),
  ...scene("shoulder", ["ירידה", "מכוונת"], ["ירידה", "לשול"], ["יורדים", "לשול"], ["עוצרים", "בשול"]),
  ...scene("mountain", ["דרכים", "הרריות"], ["דרך", "הררית"], ["כביש", "מפותל"], ["סיבוב", "חד"]),
  ...scene("skid", ["הימנעות", "מהחלקה"], ["החלקה"], ["הרכב", "מחליק"], ["כביש", "רטוב"]),
  ...scene("emergency_vehicle", ["רכב", "ביטחון"], ["רכב", "בטחון"], ["רכב", "חירום"], ["אמבולנס"]),
  ...scene("railway", ["מסילת", "ברזל"], ["מסילת", "הרכבת"], ["פסי", "רכבת"], ["פסי", "הרכבת"]),
  ...scene("night", ["זמן", "תאורה"], ["נהיגה", "בלילה"], ["נוהגים", "בלילה"], ["אורות", "גבוהים"]),

  ...scene("stop", ["תמרור", "עצור"], ["עצירה", "מלאה"]),
  { phrase: ["עצור"], visual: () => ({ kind: "sign", id: "stop" }), seconds: SIGN_SECONDS },
  { phrase: ["זכות", "קדימה"], visual: () => ({ kind: "sign", id: "yield" }), seconds: SIGN_SECONDS },
  { phrase: ["תן", "זכות"], visual: () => ({ kind: "sign", id: "yield" }), seconds: SIGN_SECONDS },
  { phrase: ["אין", "כניסה"], visual: () => ({ kind: "sign", id: "no_entry" }), seconds: SIGN_SECONDS },
  // Transcription writes both חציה and חצייה.
  ...scene("crosswalk", ["מעבר", "חציה"], ["מעבר", "חצייה"], ["מעברי", "חציה"], ["מעברי", "חצייה"], ["הולכי", "רגל"]),
  ...scene("lane_change", ["מחליפים", "נתיב"], ["מחליף", "נתיב"], ["להחליף", "נתיב"], ["החלפת", "נתיב"], ["החלפת", "נתיבים"], ["לעבור", "נתיב"], ["עוברים", "נתיב"], ["שטח", "המת"], ["שטח", "מת"]),
  ...scene("roundabout", ["כיכר"], ["מעגל", "תנועה"], ["מעגל", "התנועה"]),
  ...scene("parallel_parking", ...["חניה", "חנייה", "חונים", "חונה", "לחנות"].map((w) => [w, "במקביל"]), ["חניה", "מקבילה"], ["חנייה", "מקבילה"]),
  ...scene("traffic_light", ["רמזור"], ["אור", "אדום"]),
  ...scene("distance", ...["שומרים", "שומר", "שומרת", "לשמור", "שמירת", "שמרו"].flatMap((w) => [[w, "מרחק"], [w, "על", "מרחק"]]), ["מרחק", "בטוח"], ["שמירת", "רווח"]),
  ...scene("looking", ["הרגלי", "הסתכלות"], ["מסתכלים", "רחוק"], ["להסתכל", "רחוק"]),
  ...scene("stop_side", ...["עצירה", "עוצרים", "לעצור"].flatMap((w) => [[w, "בצד"], [w, "בימין"]]), ["עצירה", "וחניה", "בימין"], ["עצירה", "וחנייה", "בימין"], ["חניה", "בימין"], ["חנייה", "בימין"]),
  ...scene("keep_right", ["ימין", "הכביש"], ["נוסעים", "בימין"], ["נוסעים", "בצד", "ימין"], ["לנסוע", "בימין"], ["שומרים", "על", "ימין"], ["לשמור", "על", "ימין"]),
  ...scene("junction_approach", ...["מתקרבים", "התקרבות", "להתקרב"].flatMap((w) => [[w, "לצומת"], [w, "לצמתים"]])),
  ...scene("turn_right", ...TURN.map((w) => [w, "ימינה"])),
  ...scene("turn_left", ...TURN.map((w) => [w, "שמאלה"])),
  ...scene("u_turn", ["פרסה"]),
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
