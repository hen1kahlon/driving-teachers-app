# אפליקציה לניהול העסק של מורי נהיגה

כלי בעברית למורי נהיגה עצמאיים בישראל: אוסף הכנסות והוצאות לרואה החשבון, עורך ומפרסם סרטונים ומרכז פניות. בעל המוצר: חן. עונים לו בעברית פשוטה.

## בתחילת כל משימה

1. לקרוא את `docs/STATUS.md`: איפה עומדים ומה חסום.
2. לקרוא את המסמך של התחום שבו עובדים, לפי המפה למטה. לא לקרוא את כל התיקייה.
3. אם המשימה משנה כיוון, ספק, עלות או פרטיות: לקרוא גם את `docs/DECISIONS.md`.

כשמסמכים סותרים זה את זה, הסדר הוא: `DECISIONS.md`, אחריו `architecture.md`, אחריו מסמך התחום, ובסוף האיפיון. האיפיון הוא חזון ולא תיאור של מה שנבנה. סתירה שלא הוכרעה: לשאול את חן, לא לבחור לבד.

## מפה: על מה עובדים, מה קוראים

| תחום | מסמך | קוד |
|---|---|---|
| חזון המוצר | `docs/driving-teachers-app-spec.md` (רק הסעיף הרלוונטי) | |
| שלבים ותנאי סיום | `docs/ROADMAP.md` | |
| ארכיטקטורה, ספקים, פרטיות | `docs/architecture.md` | `src/proxy.ts`, `src/lib/supabase`, `src/lib/crypto` |
| חסימות לפני מורים אמיתיים | `docs/open-tasks.md` | טבלת `launch_gates` |
| דוחות הכנסות | `docs/income-import.md` | `src/lib/income`, `src/app/income` |
| הוצאות, סריקה ו-OCR | `docs/expenses.md`, `docs/ocr-benchmark.md` | `src/lib/expenses`, `src/lib/scan`, `src/app/expenses` |
| הרשמה, פרופיל ופרטי העסק | `docs/tax-spec.md` סעיף 2 | `src/app/profile`, `src/lib/profile.ts`, `src/lib/validation.ts` |
| מע"מ, מקדמות ודוח שנתי | `docs/tax-spec.md`, `docs/tax-rules.md` | `src/lib/tax`, `src/app/deadlines`, `src/app/vat` |
| חבילה לרואה החשבון | `docs/accountant-package.md` | `src/lib/accountant`, `src/app/accountant` |
| ניווט ועיצוב: הסרגל התחתון, האזורים והאריחים | | `src/lib/nav.ts`, `src/components/BottomBar.tsx`, `src/app/globals.css` |
| "מה צריך תשומת לב" | `docs/digest.md` | `src/lib/digest`, `src/app/home` |
| דוח חודשי | `docs/monthly-report.md` | `src/lib/report`, `src/app/report` |
| העלאה ועריכה של סרטונים | `docs/videos.md`, `docs/video-editing.md`, `docs/local-editing-he.md` | `src/lib/video`, `src/app/videos`, `worker` |
| משימות לימוד והמחשות | `docs/video-editing.md` | `src/lib/video/lessons.ts`, `src/app/lessons`, `public/lesson-films` |
| אמצעי המחשה ולוח ציור | `docs/aids.md` | `src/lib/board`, `src/app/aids`, `public/board` |
| פרסום ברשתות | `docs/publishing.md` | `src/lib/social`, `src/app/social`, `src/app/connect` |
| לידים ודף ציבורי | `docs/leads.md` | `src/lib/leads`, `src/app/leads`, `src/app/l` |
| חבילות מנוי | `docs/plans.md` | `src/lib/plans`, `src/app/plan` |
| ניהול ותמיכה | `docs/support-access.md` | `src/lib/support`, `src/app/admin`, `src/app/support` |
| תנאי שימוש ופרטיות | `docs/open-tasks.md` (`lawyer_review`) | `src/lib/terms.ts`, `src/app/terms`, `src/app/accept`, `src/app/privacy` |
| רשימת בתי הספר | `docs/schools-sources.md` | `src/app/admin/schools` |
| הקמה והגדרות | `README.md`, `docs/setup-guide-he.md`, `.env.example` | |

## כללי ברזל

**מוצר**
- אין יומן שיעורים, אין שיבוץ ואין הפקת קבלות או חשבוניות לתלמידים.
- לא שומרים סיסמאות של תוכנות אחרות ולא נכנסים אליהן אוטומטית.
- שום דבר לא נשלח, מתפרסם או מחויב בלי אישור מפורש של המורה.
- לא מנחשים. נתון חסר או לא ברור עובר לאישור המורה.
- מחירים, שעות ותנאים של מורה מגיעים מהפרופיל שלו, לא מהקוד.

**פרטיות**
- **המאגר ב-GitHub ציבורי.** אין בו סודות, מסמכים אמיתיים, פרטים אישיים או תיאור של חולשה פתוחה. זה כולל הודעות commit וטקסט של PR. חומר פנימי נשמר ב-`private/`, שחסומה מ-git.
- כל מורה רואה רק את הנתונים שלו, וההפרדה נאכפת במסד עצמו (RLS) ולא רק במסך.
- הקובץ המקורי שהמורה העלה נשמר ללא שינוי.
- דוחות הכנסות לא נשלחים ל-AI או לשירות חיצוני.
- לוגים רק דרך `logEvent`, בלי תוכן אישי. המנהל לא רואה תוכן של מורה בלי קוד גישה ממנו.
- בדיקות רק עם נתונים מומצאים, בקבצים ששמם מסתיים ב-`-FAKE`.

**מסך**
- עברית וימין לשמאל, קודם לטלפון, שפה בלי מונחים מקצועיים, ועד שתי לחיצות לפעולה נפוצה.

## איך עובדים

- שלבים קטנים. בסוף כל שלב: מה נבנה, איך חן בודק את זה, והמתנה לאישור.
- ספק חדש, עלות חדשה או שינוי ארכיטקטורה: שתי אפשרויות והמלצה, ורק אחרי אישור בונים.
- שינוי במסד הוא מיגרציה חדשה ב-`supabase/migrations`, ולא עריכה של קיימת. טבלה או הרשאה חדשה מקבלת בדיקת הפרדה בין מורים ב-`tests/db`.
- לא מריצים מיגרציה במסד החי בלי אישור מפורש.

## בדיקות

```bash
npm run lint      # טיפוסים
npm test          # בדיקות יחידה
npm run test:db   # מול Supabase מקומי, דורש Docker
```

אם בדיקה לא רצה, אומרים זאת במפורש.

## בסוף כל משימה

- השתנה מה שבנוי, חסום או הבא בתור: לעדכן את `docs/STATUS.md`.
- חן החליט משהו: להוסיף שורה ל-`docs/DECISIONS.md`.
- השתנתה התנהגות של תחום: לעדכן את המסמך שלו.
