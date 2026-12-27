// The learning goals of the student card for a private automatic car, in the order of the card.
// Every goal has an animation (scenes.ts) and a picture (worker/lessons.ts).
import type { SceneId } from "./visuals";

export type Lesson = { stage: string; chapter: string; n: number; title: string; scene: SceneId };

type Goal = [title: string, scene: SceneId];
const chapter = (stage: string, name: string, goals: Goal[]): Lesson[] =>
  goals.map(([title, scene], i) => ({ stage, chapter: name, n: i + 1, title, scene }));

/** Animations that are not a goal of the card. */
export const EXTRAS: { title: string; scene: SceneId }[] = [{ title: "תמרור עצור", scene: "stop" }, { title: "כיכר", scene: "roundabout" }, { title: "חניה במקביל", scene: "parallel_parking" }];

/** All the animations by subject, for the page of the teaching aids. */
export const TOPICS: { name: string; scenes: SceneId[] }[] = [
  { name: "צמתים, רמזורים ופניות", scenes: ["junction_approach", "traffic_light", "priority_signs", "stop", "intersection", "turn_right", "turn_left", "u_turn"] },
  { name: "כיכר", scenes: ["roundabout"] },
  { name: "נתיבים, מרחק ועקיפה", scenes: ["keep_right", "lane_change", "distance", "speed", "overtaking", "being_overtaken", "give_way_road"] },
  { name: "הולכי רגל, רכב ביטחון ומסילה", scenes: ["crosswalk", "emergency_vehicle", "railway"] },
  { name: "עצירה וחניה", scenes: ["stop_side", "parallel_parking", "reverse_bay", "curb_marks", "leave_blocked"] },
  { name: "נסיעה לאחור", scenes: ["reverse_straight", "reverse_stop", "reverse_turn"] },
  { name: "דרך מהירה, הרים ולילה", scenes: ["highway", "mountain", "night"] },
  { name: "מצבי חירום", scenes: ["sudden_danger", "skid", "shoulder", "shoulder_emergency"] },
  { name: "הכרת הרכב", scenes: ["enter_exit", "seating", "controls", "safety_systems", "dashboard", "engine_start", "secure_car"] },
  { name: "תפעול ושליטה", scenes: ["looking", "move_off", "slow_stop", "steer_straight", "steer_turn", "manual_gear", "creep", "target_stop", "downhill_start", "no_handbrake_start", "uphill_start"] },
];

export const STAGES_OF_CARD = { א: "תפעול", ב: "הדרך", ג: "התנועה", ד: "משימות" } as const;
export type StageOfCard = keyof typeof STAGES_OF_CARD;
export const stageOf = (value: unknown): StageOfCard => (typeof value === "string" && Object.hasOwn(STAGES_OF_CARD, value) ? (value as StageOfCard) : "א");

export const LESSONS: Lesson[] = [
  ...chapter("א", "א", [["כניסה ויציאה מהרכב", "enter_exit"], ["מערכות התפעול", "controls"], ["מערכות הבטיחות", "safety_systems"], ["מערכות הבקרה והמידע", "dashboard"], ["ישיבה נכונה ופעולות הכנה לנסיעה", "seating"], ["התנעת מנוע", "engine_start"], ["תחילת נסיעה והאצה ברכב אוטומט", "move_off"], ["האטה ועצירה ברכב אוטומט", "slow_stop"], ["אבטחת הרכב והדממת המנוע", "secure_car"]]),
  ...chapter("א", "ב", [["היגוי בקו ישר", "steer_straight"], ["היגוי בהפניות הרכב", "steer_turn"], ["שימוש ידני בתיבת הילוכים אוטומטית", "manual_gear"]]),
  ...chapter("א", "ג", [["נסיעה במהירות נמוכה בעזרת בלם", "creep"], ["עצירת מטרה בנסיעה קדימה", "target_stop"], ["תחילת נסיעה במורד ונסיעה במהירות נמוכה מאוד", "downhill_start"], ["תחילת נסיעה ללא שימוש בבלם העזר ונסיעה במהירות נמוכה מאוד", "no_handbrake_start"], ["תחילת נסיעה במעלה תלול", "uphill_start"], ["נסיעה לאחור בקו ישר", "reverse_straight"]]),
  ...chapter("ב", "א", [["הרגלי הסתכלות נכונים", "looking"], ["נסיעה בימין הכביש", "keep_right"], ["החלפת נתיבים", "lane_change"], ["עצירה וחניה בימין הכביש או בשמאלו", "stop_side"]]),
  ...chapter("ב", "ב", [["התקרבות לצמתים, מיקום וחציה", "junction_approach"], ["פניות ימינה", "turn_right"], ["פניות שמאלה", "turn_left"], ["פניות פרסה", "u_turn"], ["עצירת מטרה בנסיעה לאחור", "reverse_stop"], ["הפניות הרכב בנסיעה לאחור", "reverse_turn"], ["חנייה בנסיעה לאחור", "reverse_bay"], ["יציאה ממקום חסום", "leave_blocked"]]),
  ...chapter("ג", "א", [["מהירות הנסיעה", "speed"], ["שמירת רווח", "distance"], ["התנהגות נוהג רכב שנעקף", "being_overtaken"], ["עקיפת רכב נוסע", "overtaking"]]),
  ...chapter("ג", "ב", [["מתן זכות קדימה בדרך (לא בצומת)", "give_way_road"], ["מתן זכות קדימה בצומת שאינו מתומרר ואינו מרומזר", "intersection"], ["מתן זכות קדימה בצומת בו מוצבים תמרורי מתן זכות קדימה", "priority_signs"], ["מתן זכות קדימה בצומת מרומזר", "traffic_light"], ["התאמת הנהיגה להולכי רגל", "crosswalk"], ["חנייה בהתאם לסימונים על פני הדרך", "curb_marks"]]),
  ...chapter("ד", "א", [["נהיגה בדרכים שאינן עירוניות במהירויות גבוהות", "highway"], ["פעולות במקרה של סכנה פתאומית", "sudden_danger"], ["ירידה מכוונת / רצונית לשול וחזרה לכביש", "shoulder"], ["ירידת חירום לשול וחזרה ממנו", "shoulder_emergency"], ["נהיגה בדרכים הרריות צרות ומפותלות", "mountain"]]),
  ...chapter("ד", "ב", [["הימנעות מהחלקה והיחלצות ממנה", "skid"], ["התייחסות לרכב ביטחון", "emergency_vehicle"], ["התנהגות במפגש מסילת ברזל", "railway"], ["נהיגה בזמן תאורה", "night"]]),
];

/** Every animation that has a film on the site. */
export const FILMS: { title: string; scene: SceneId }[] = [...LESSONS, ...EXTRAS];
