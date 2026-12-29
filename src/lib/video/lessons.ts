// The learning goals of the student cards: a private automatic car, and a motorcycle, each in the order of its card.
// Every goal has an animation (scenes.ts) and a picture (worker/lessons.ts).
import type { SceneId } from "./visuals";

export type Lesson = { stage: string; chapter: string; n: number; title: string; scene: SceneId };

type Goal = [title: string, scene: SceneId];
const chapter = (stage: string, name: string, goals: Goal[]): Lesson[] =>
  goals.map(([title, scene], i) => ({ stage, chapter: name, n: i + 1, title, scene }));

/** Animations that are not a goal of the card. */
export const EXTRAS: { title: string; scene: SceneId }[] = [{ title: "תמרור עצור", scene: "stop" }, { title: "מעגל תנועה", scene: "roundabout" }, { title: "חניה במקביל", scene: "parallel_parking" }];

/** All the animations by subject, for the page of the teaching aids. */
export const TOPICS: { name: string; scenes: SceneId[] }[] = [
  { name: "צמתים, רמזורים ופניות", scenes: ["junction_approach", "traffic_light", "priority_signs", "stop", "intersection", "turn_right", "turn_left", "u_turn"] },
  { name: "מעגל תנועה", scenes: ["roundabout"] },
  { name: "נתיבים, מרחק ועקיפה", scenes: ["keep_right", "lane_change", "distance", "speed", "overtaking", "being_overtaken", "give_way_road"] },
  { name: "הולכי רגל, רכב ביטחון ומסילה", scenes: ["crosswalk", "emergency_vehicle", "railway"] },
  { name: "עצירה וחניה", scenes: ["stop_side", "parallel_parking", "reverse_bay", "curb_marks", "leave_blocked"] },
  { name: "נסיעה לאחור", scenes: ["reverse_straight", "reverse_stop", "reverse_turn"] },
  { name: "דרך מהירה, הרים ולילה", scenes: ["highway", "mountain", "night"] },
  { name: "מצבי חירום", scenes: ["sudden_danger", "skid", "shoulder", "shoulder_emergency"] },
  { name: "הכרת הרכב", scenes: ["enter_exit", "seating", "controls", "safety_systems", "dashboard", "engine_start", "secure_car"] },
  { name: "תפעול ושליטה", scenes: ["looking", "move_off", "slow_stop", "steer_straight", "steer_turn", "manual_gear", "creep", "target_stop", "downhill_start", "no_handbrake_start", "uphill_start"] },
  { name: "אופנוע: הכרה ותפעול", scenes: ["m_protection", "m_dashboard", "m_check", "m_sit", "m_stand", "m_start", "m_first_gear", "m_park", "m_pillion", "m_slopes", "m_gears_stop"] },
  { name: "אופנוע: תרגילים במגרש", scenes: ["m_clutch", "m_target_stop", "m_turns", "m_stop_in_turn", "m_swerve", "m_slalom", "m_eight"] },
  { name: "אופנוע: נסיעה בכביש", scenes: ["m_looking", "m_keep_right", "m_lane_change", "m_stop_side", "m_speed", "m_distance", "m_being_overtaken", "m_overtaking", "m_give_way_road", "m_emergency_vehicle", "m_railway"] },
  { name: "אופנוע: צמתים ופניות", scenes: ["m_junction_approach", "m_turn_right", "m_turn_left", "m_u_turn", "m_intersection", "m_priority_signs", "m_traffic_light", "m_crosswalk"] },
  { name: "אופנוע: דרך מהירה, סכנות ולילה", scenes: ["m_highway", "m_mountain", "m_skid", "m_sudden_danger", "m_shoulder", "m_night"] },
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

/** The card of the motorcycle: 43 goals with one count for all the stages, and no chapters. */
const MOTO_CARD: Record<StageOfCard, Goal[]> = {
  א: [["הכרת מערכות הבטיחות, תפעול החירום ומיגון הרוכב, נוסע נוסף ומטען קשור", "m_protection"], ["הכרת מערכות המידע והבקרה", "m_dashboard"], ["בדיקה כללית של האופנוע", "m_check"], ["ישיבה ואחיזת הכידון", "m_sit"], ["הורדת האופנוע מרגליותיו והעלאתו עליהן", "m_stand"], ["התנעת המנוע", "m_start"], ["תחילת נסיעה, האטה ועצירה בהילוך ראשון", "m_first_gear"], ["הדממת המנוע והחניית האופנוע (בכל המצבים)", "m_park"], ["נסיעה איטית בעזרת המצמד בקו ישר ובהפניות", "m_clutch"], ["עצירת מטרה", "m_target_stop"], ["נסיעה בהפניות שמאלה וימינה", "m_turns"], ["עצירות תוך כדי פניות מימין לשמאל", "m_stop_in_turn"], ["התחמקות ממכשול ותרגול רכיבה ביד אחת", "m_swerve"], ["רכיבה בתוך מסלול מפותל", "m_slalom"], ["רכיבה תוך ביצוע שמיניות", "m_eight"], ["העלאת והורדת נוסע", "m_pillion"], ["תחילת נסיעה במורד ובמעלה", "m_slopes"], ["עצירה בכל ומכל הילוך", "m_gears_stop"]],
  ב: [["הרגלי הסתכלות נכונים", "m_looking"], ["נסיעה בימין הכביש", "m_keep_right"], ["החלפת נתיבים", "m_lane_change"], ["עצירה וחניה בימין הכביש או בשמאלו", "m_stop_side"], ["התקרבות לצמתים, מיקום וחצייה", "m_junction_approach"], ["פניות ימינה", "m_turn_right"], ["פניות שמאלה", "m_turn_left"], ["פניות פרסה", "m_u_turn"]],
  ג: [["מהירות הנסיעה", "m_speed"], ["שמירת רווח", "m_distance"], ["התנהגות רוכב אופנוע שנעקף", "m_being_overtaken"], ["עקיפת רכב נוסע", "m_overtaking"], ["מתן זכות קדימה בדרך (לא בצומת)", "m_give_way_road"], ["מתן זכות קדימה בצומת שאינו מתומרר ואינו מרומזר", "m_intersection"], ["מתן זכות קדימה בצומת בו מוצבים תמרורי מתן זכות קדימה", "m_priority_signs"], ["מתן זכות קדימה בצומת מרומזר", "m_traffic_light"], ["התאמת הנהיגה להולכי רגל", "m_crosswalk"]],
  ד: [["נהיגה בדרכים שאינן עירוניות במהירויות גבוהות", "m_highway"], ["הימנעות מהחלקה", "m_skid"], ["פעולות במקרה של סכנה פתאומית", "m_sudden_danger"], ["ירידה מכוונת לשוליים וחזרה לכביש", "m_shoulder"], ["נהיגה בדרכים הרריות, צרות ומפותלות", "m_mountain"], ["התייחסות לרכב ביטחון", "m_emergency_vehicle"], ["התנהגות במפגש מסילת ברזל", "m_railway"], ["נהיגה בזמן תאורה", "m_night"]],
};
export const MOTO_LESSONS: Lesson[] = (Object.keys(MOTO_CARD) as StageOfCard[]).flatMap((stage) => MOTO_CARD[stage].map(([title, scene]) => ({ stage, chapter: "", n: 0, title, scene }))).map((l, i) => ({ ...l, n: i + 1 }));

/** The two cards, for the tabs of the lessons screen. */
export const CARDS = {
  car: { name: "רכב", about: "לרכב אוטומטי", lessons: LESSONS, stages: STAGES_OF_CARD },
  moto: { name: "אופנוע", about: "לאופנוע", lessons: MOTO_LESSONS, stages: { א: "הכרה", ב: "הדרך", ג: "התנועה", ד: "משימות" } },
} as const;
export type Vehicle = keyof typeof CARDS;
export const vehicleOf = (value: unknown): Vehicle => (value === "moto" ? "moto" : "car");
/** "שלב ב: הדרך · פרק א · משימה 3" */
export const placeOf = (vehicle: Vehicle, l: Lesson) => `${vehicle === "moto" ? "אופנוע · " : ""}שלב ${l.stage}: ${CARDS[vehicle].stages[stageOf(l.stage)]}${l.chapter ? ` · פרק ${l.chapter}` : ""} · משימה ${l.n}`;

/** Every animation that has a film on the site. */
export const FILMS: { title: string; scene: SceneId }[] = [...LESSONS, ...EXTRAS, ...MOTO_LESSONS];
