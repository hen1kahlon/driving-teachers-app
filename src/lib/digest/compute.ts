// "What needs attention" for a teacher, from already-loaded counts. Pure, so it is easy to test.
import { qty } from "@/lib/he";

export type DigestInput = {
  today: string; // YYYY-MM-DD, Israel
  /** Counted expense documents in the last months: month = YYYY-MM-01. */
  countedExpenses: { month: string; category: string | null }[];
  expensesWaiting: number; // pending or processing
  expensesUnreadable: number;
  expensesPossibleDuplicate: number;
  incomeReportsToReview: number;
  /** Months (YYYY-MM-01) with at least one counted income line, last months only. */
  incomeMonths: string[];
  hasEverUploadedIncome: boolean;
  /** State of the accountant package for the last completed period. */
  packageState: "done" | "unsent" | "missing";
  packagePeriodText: string;
  packagePeriodStart: string;
  packagePeriodEnd: string;
  /** Anything at all from that period: income or expenses, counted or not. */
  packagePeriodHasData: boolean;
  /** The day the teacher joined, or null when it could not be read. */
  joinedOn: string | null;
  /** Videos that will be deleted within a week. */
  videosGoingSoon: number;
};

export type DigestItem = { key: string; text: string; href: string; level: "action" | "heads_up" };

/** Categories that normally repeat every month. Parts and "other" are irregular, so they are never flagged. */
export const MONTHLY_CATEGORIES: Record<string, string> = { fuel: "דלק", insurance: "ביטוח" };
/** The month is young until this day, so a missing monthly document is not flagged yet. */
export const GRACE_DAY = 10;

const firstOf = (d: string) => `${d.slice(0, 7)}-01`;
export function addMonths(firstOfMonth: string, n: number): string {
  const y = Number(firstOfMonth.slice(0, 4));
  const m = Number(firstOfMonth.slice(5, 7)) - 1 + n;
  const date = new Date(Date.UTC(y, m, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

const MONTHS_HE = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const monthName = (m: string) => MONTHS_HE[Number(m.slice(5, 7)) - 1];

export function computeDigest(i: DigestInput): DigestItem[] {
  const items: DigestItem[] = [];
  const thisMonth = firstOf(i.today);
  const prev = [1, 2, 3].map((n) => addMonths(thisMonth, -n));

  // A period that ended before the teacher joined, with nothing in it, is not ours to remind about.
  const packageIsOurs = i.packagePeriodHasData || i.joinedOn === null || i.packagePeriodEnd >= i.joinedOn;
  if (i.packageState === "missing" && packageIsOurs)
    items.push({ key: "package_missing", level: "action", href: `/accountant?start=${i.packagePeriodStart}`, text: `התקופה ${i.packagePeriodText} הסתיימה. כדאי לבדוק שהכול נקלט ולהכין חבילה לרואה החשבון.` });
  if (i.packageState === "unsent")
    items.push({ key: "package_unsent", level: "action", href: `/accountant?start=${i.packagePeriodStart}`, text: `החבילה של ${i.packagePeriodText} מוכנה ועוד לא נשלחה.` });

  if (i.expensesUnreadable > 0)
    items.push({ key: "unreadable", level: "action", href: "/expenses", text: `${qty(i.expensesUnreadable, "עמוד הוצאות אחד לא נקרא וממתין", "עמודי הוצאות לא נקראו וממתינים")} להשלמה שלך.` });
  if (i.expensesPossibleDuplicate > 0)
    items.push({ key: "duplicates", level: "action", href: "/expenses", text: `${qty(i.expensesPossibleDuplicate, "כפילות אפשרית אחת מחכה להחלטה. היא לא נספרת", "כפילויות אפשריות מחכות להחלטה. הן לא נספרות")} עד שתחליט/י.` });
  if (i.incomeReportsToReview > 0)
    items.push({ key: "income_review", level: "action", href: "/income", text: `${qty(i.incomeReportsToReview, "דוח הכנסות אחד עם אזהרות מחכה", "דוחות הכנסות עם אזהרות מחכים")} לבדיקה.` });
  if (i.videosGoingSoon > 0)
    items.push({ key: "videos_going", level: "action", href: "/videos", text: i.videosGoingSoon === 1 ? "סרטון אחד יימחק בשבוע הקרוב. כדאי לסיים או להוריד אותו לפני כן." : `${i.videosGoingSoon} סרטונים יימחקו בשבוע הקרוב. כדאי לסיים או להוריד אותם לפני כן.` });
  if (i.expensesWaiting > 0)
    items.push({ key: "waiting", level: "heads_up", href: "/expenses", text: `${qty(i.expensesWaiting, "עמוד הוצאות אחד שמור וממתין", "עמודי הוצאות שמורים וממתינים")} לקריאה.` });

  // A monthly document that normally arrives, and has not arrived this month.
  if (Number(i.today.slice(8, 10)) >= GRACE_DAY) {
    for (const [cat, he] of Object.entries(MONTHLY_CATEGORIES)) {
      const seenIn = (m: string) => i.countedExpenses.some((e) => e.month === m && e.category === cat);
      const habit = prev.filter(seenIn).length >= 2;
      if (habit && !seenIn(thisMonth))
        items.push({ key: `missing_${cat}`, level: "heads_up", href: "/expenses", text: `החודש עוד לא נקלטה חשבונית ${he}. בדרך כלל יש כזו כל חודש.` });
    }
  }

  // Income: the month that just ended has no income, although the teacher uploads reports.
  const lastMonth = prev[0];
  if (i.hasEverUploadedIncome && !i.incomeMonths.includes(lastMonth) && Number(i.today.slice(8, 10)) >= 3)
    items.push({ key: "income_last_month", level: "heads_up", href: "/income", text: `אין הכנסות מ${monthName(lastMonth)}. אולי חסר דוח הכנסות.` });

  return items;
}
