// The learning goals of the student card for a private automatic car, in the order of the card.
// A goal with a `scene` has an animation (scenes.ts) and a picture (worker/lessons.ts).
import type { SceneId } from "./visuals";

export type Lesson = { stage: string; chapter: string; n: number; title: string; scene?: SceneId };

type Goal = string | [title: string, scene: SceneId];
const chapter = (stage: string, name: string, goals: Goal[]): Lesson[] =>
  goals.map((g, i) => (typeof g === "string" ? { stage, chapter: name, n: i + 1, title: g } : { stage, chapter: name, n: i + 1, title: g[0], scene: g[1] }));

export const STAGES_OF_CARD = { א: "תפעול", ב: "הדרך", ג: "התנועה", ד: "משימות" } as const;

export const LESSONS: Lesson[] = [
  ...chapter("א", "א", ["כניסה ויציאה מהרכב", "מערכות התפעול", "מערכות הבטיחות", "מערכות הבקרה והמידע", "ישיבה נכונה ופעולות הכנה לנסיעה", "התנעת מנוע", "תחילת נסיעה והאצה ברכב אוטומט", "האטה ועצירה ברכב אוטומט", "אבטחת הרכב והדממת המנוע"]),
  ...chapter("א", "ב", ["היגוי בקו ישר", "היגוי בהפניות הרכב", "שימוש ידני בתיבת הילוכים אוטומטית"]),
  ...chapter("א", "ג", ["נסיעה במהירות נמוכה בעזרת בלם", "עצירת מטרה בנסיעה קדימה", "תחילת נסיעה במורד ונסיעה במהירות נמוכה מאוד", "תחילת נסיעה ללא שימוש בבלם העזר ונסיעה במהירות נמוכה מאוד", "תחילת נסיעה במעלה תלול", "נסיעה לאחור בקו ישר"]),
  ...chapter("ב", "א", [["הרגלי הסתכלות נכונים", "looking"], ["נסיעה בימין הכביש", "keep_right"], ["החלפת נתיבים", "lane_change"], ["עצירה וחניה בימין הכביש או בשמאלו", "stop_side"]]),
  ...chapter("ב", "ב", [["התקרבות לצמתים, מיקום וחציה", "junction_approach"], ["פניות ימינה", "turn_right"], ["פניות שמאלה", "turn_left"], ["פניות פרסה", "u_turn"], ["עצירת מטרה בנסיעה לאחור", "reverse_stop"], ["הפניות הרכב בנסיעה לאחור", "reverse_turn"], ["חנייה בנסיעה לאחור", "reverse_bay"], ["יציאה ממקום חסום", "leave_blocked"]]),
  ...chapter("ג", "א", ["מהירות הנסיעה", ["שמירת רווח", "distance"], "התנהגות נוהג רכב שנעקף", "עקיפת רכב נוסע"]),
  ...chapter("ג", "ב", ["מתן זכות קדימה בדרך (לא בצומת)", ["מתן זכות קדימה בצומת שאינו מתומרר ואינו מרומזר", "intersection"], ["מתן זכות קדימה בצומת בו מוצבים תמרורי מתן זכות קדימה", "stop"], ["מתן זכות קדימה בצומת מרומזר", "traffic_light"], ["התאמת הנהיגה להולכי רגל", "crosswalk"], "חנייה בהתאם לסימונים על פני הדרך"]),
  ...chapter("ד", "א", ["נהיגה בדרכים שאינן עירוניות במהירויות גבוהות", "פעולות במקרה של סכנה פתאומית", "ירידה מכוונת / רצונית לשול וחזרה לכביש", "ירידת חירום לשול וחזרה ממנו", "נהיגה בדרכים הרריות צרות ומפותלות"]),
  ...chapter("ד", "ב", ["הימנעות מהחלקה והיחלצות ממנה", "התייחסות לרכב ביטחון", "התנהגות במפגש מסילת ברזל", "נהיגה בזמן תאורה"]),
];
