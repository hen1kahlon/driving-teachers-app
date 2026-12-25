# אפליקציה למורי נהיגה

אפליקציה בעברית שאוספת הכנסות והוצאות של מורה נהיגה ומכינה חבילה לרואה החשבון, באישור המורה.

- אפיון: `docs/driving-teachers-app-spec.md`
- תוכנית שלב 1: `docs/claude-code-stage1-prompt.md`
- ארכיטקטורה מאושרת: `docs/architecture.md`
- **משימות חובה לפני מורים אמיתיים:** `docs/open-tasks.md`

## מצב: שלב 1א (יסודות)
הרשמה והתחברות (מייל, וגוגל אחרי הגדרה), פרופיל מורה, בחירת בית ספר עם חיפוש ו"לא מצאתי", תקופת דיווח לבחירת המורה, מנוי ניסיון בלי חיוב, תפקידי מורה ומנהל, הצפנת שדות רגישים וחסימת הרשמה עד שהמשימות הפתוחות נסגרות.

## שלב 1ד, חלק א: הוצאות
העלאת קבלות וחשבוניות (PDF, תמונות, צילומי מסך, ZIP), פיצול לעמודים, קריאה עם Claude, כפילויות, שיוך לחודש ותקרה חודשית. פרטים והוראות למפתח Anthropic: `docs/expenses.md`.

## שלב 1ד, חלק ב: צילום עם סריקה חכמה
צילום קבלות ברצף מהמצלמה, עם בחירת חודש. זיהוי הדף, יישור וניקוי צללים נעשים בקוד שלנו בלבד (בטלפון ובשרת), והצילום המקורי נשמר. פרטים: `docs/expenses.md`.

## הרצה מקומית
דרוש Docker.

```bash
npm install
npx supabase start          # מסד, התחברות ואחסון מקומיים. מריץ את המיגרציות ואת seed.sql
cp .env.example .env.local  # ולמלא את המפתחות מ-`npx supabase status`, ומפתח-אב אקראי
npm run dev                 # http://localhost:3000
# בלי מפתח Anthropic: OCR_PROVIDER=fixtures npm run dev  (תשובות לדוגמה לקבלות המומצאות בלבד)
```

חשבונות בדיקה שמותר לרשום בזמן הבנייה: `teacher1@example.com`, `teacher2@example.com`, `admin@example.com`.

## בדיקות
```bash
npm test          # הצפנה, אימות טפסים, לוגים בלי מידע אישי
npm run test:db   # מול Supabase המקומי: בידוד בין מורים, חסימת הרשמה, מנהל עם אימות דו-שלבי, יומן ביקורת
npm run lint      # בדיקת טיפוסים
npm run build && npm run check:bundle  # קריאת PDF רק עם הקבצים שעולים לאוויר
npm run ocr:benchmark  # השוואת Sonnet מול Haiku על קבלות מומצאות (דורש מפתח, עולה סנטים)
```

## כניסה עם Google
1. ב-Google Cloud: ליצור OAuth Client מסוג Web, עם כתובת החזרה `https://<project>.supabase.co/auth/v1/callback`.
2. ב-Supabase: Authentication, Providers, Google: להזין Client ID ו-Secret.
3. להגדיר `NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED=true`.

## כללים
- אין מסמכים אמיתיים בריפו. רק נתונים מומצאים (`.gitignore` חוסם PDF ותיקיות `samples/`, `private/`).
- אין סליקה, אין שם ואין מחיר. שם האפליקציה והמחיר הם הגדרות בטבלת `app_settings`.
