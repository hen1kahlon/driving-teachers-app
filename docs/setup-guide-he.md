# חיבור הספקים: מה חן עושה, צעד אחר צעד

עודכן: 26.12.2026.

**שלושה כללים:**
- כל חשבון, סיסמה, כרטיס ומפתח אתה פותח ומכניס בעצמך. לא שולחים מפתח בצ'אט ולא מצלמים אותו.
- מפתח של האתר נכנס רק ל-Vercel: Settings, ואז Environment Variables, עם סימון **Sensitive** ובסביבת Production. אחרי שמירה עושים Redeploy, אחרת האתר לא רואה אותו.
- עד שהאפליקציה נפתחת למורים, הכול רק עם נתונים וסרטונים מומצאים.

**איך יודעים שזה עובד:** באתר, במסך ניהול, "חיבורים", לוחצים "לבדוק עכשיו". הבדיקה לא שולחת, לא מפרסמת ולא עולה כסף.

אפשר לעשות כל חלק לבד, ובכל סדר. הסדר כאן הוא המומלץ.

## חלק 1: הגדרות האפליקציה (5 דקות, בלי חשבון חדש)

ב-Vercel מוסיפים:

| שם | מה מכניסים |
|---|---|
| `APP_URL` | `https://driving-teachers-app.vercel.app` (בלי לוכסן בסוף) |
| `CRON_SECRET` | מחרוזת אקראית |
| `OAUTH_STATE_KEY` | מחרוזת אקראית אחרת |
| `SUPPORT_CODE_KEY` | מחרוזת אקראית שלישית |

מחרוזת אקראית חדשה, לכל אחד בנפרד:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

קודי תמיכה שנוצרו לפני שהכנסת את `SUPPORT_CODE_KEY` יפסיקו לעבוד, וצריך ליצור חדשים.

## חלק 2: קריאת קבלות עם Claude

1. נכנסים ל-platform.claude.com, פותחים חשבון וטוענים את הסכום הקטן ביותר. לא מפעילים טעינה אוטומטית.
2. יוצרים API key ומכניסים אותו ל-Vercel בשם `ANTHROPIC_API_KEY`.
3. אחרי "לבדוק עכשיו", נכנסים להוצאות. העמודים המומצאים שמחכים ייקראו.
4. **לפני מורה אמיתי:** מבקשים מ-Anthropic הסכם "בלי שמירה" (Zero Data Retention) דרך claude.com/contact-sales. זה אחד משערי ההשקה.

## חלק 3: מפתח ההצפנה ב-AWS תל אביב

1. פותחים חשבון ב-aws.amazon.com, ומפעילים אימות דו-שלבי על המשתמש הראשי.
2. בתפריט החשבון, תחת AWS Regions, מפעילים את האזור **Israel (Tel Aviv)**. הוא כבוי כברירת מחדל. אחר כך בוחרים אותו למעלה.
3. בשירות KMS: Create key, סוג Symmetric, שימוש Encrypt and decrypt. מעתיקים את ה-ARN שלו. הוא מתחיל ב-`arn:aws:kms:il-central-1:`.
4. בשירות IAM יוצרים משתמש חדש **בלי** גישה למסך, ונותנים לו רק את ההרשאה הזו (במקום `KEY-ARN` שמים את ה-ARN):

```json
{ "Version": "2012-10-17", "Statement": [{ "Effect": "Allow", "Action": ["kms:Encrypt", "kms:Decrypt"], "Resource": "KEY-ARN" }] }
```

5. למשתמש הזה יוצרים Access key, ומכניסים ל-Vercel: `KMS_KEY_ARN`, `KMS_ACCESS_KEY_ID`, `KMS_SECRET_ACCESS_KEY`.
6. Redeploy ו"לבדוק עכשיו". צריך להופיע שהמפתח עובד אבל האפליקציה עוד לא משתמשת בו.
7. משנים ב-Vercel את `ENCRYPTION_KEY_PROVIDER` ל-`aws-kms`, שוב Redeploy, ובאותו מסך לוחצים "העברת המפתחות ל-AWS".
8. את `ENCRYPTION_MASTER_KEY` משאירים עד שכתוב "כל המפתחות מוגנים ב-AWS תל אביב", וגם חלק 1 הושלם.

**חשוב:** אם מוחקים את המפתח ב-AWS, אי אפשר יותר לפתוח אף מסמך של אף מורה. לא מוחקים אותו לעולם.

## חלק 4: תמלול ועריכת סרטונים, במחשב שלך

**חשבונות להשוואה (מספיק אחד כדי להתחיל):**
- **Soniox:** ב-console.soniox.com. האזור האירופי דורש בקשה: Security & compliance, ואז Region access. אחרי האישור פותחים פרויקט חדש באזור Europe, ויוצרים בו מפתח. עד האישור אפשר מפתח רגיל עם `SONIOX_REGION=us`, רק לסרטון מומצא.
- **ElevenLabs:** ב-elevenlabs.io, יוצרים API key עם הרשאה ל-Speech to Text בלבד.

**גופן:** מורידים את Heebo מ-fonts.google.com/specimen/Heebo, ושמים את קובצי ה-ttf בתיקייה `worker\fonts`.

**הפעלה:**
1. לחיצה כפולה על `worker\start.cmd`. בפעם הראשונה נפתח קובץ הגדרות (`.env.worker`). ממלאים את כתובת Supabase, המפתח הסודי שלו ומפתחות התמלול, ושומרים. הקובץ נשאר רק במחשב שלך.
2. שוב לחיצה כפולה. קודם רצה בדיקה, ואם הכול תקין העריכה מתחילה. היא עובדת כל עוד החלון פתוח והמחשב לא במצב שינה.

**ההשוואה:** מצלמים סרטון מומצא של דקה, כותבים בקובץ טקסט מה באמת נאמר, ומריצים:

```powershell
npm run transcribe:compare -- "C:\path\video.mp4" --correct "C:\path\text.txt"
```

רואים את שני התמלולים ואת אחוז הטעויות. אחרי הבחירה כותבים את השם ב-`TRANSCRIBE_PROVIDER`.

## חלק 5: פרסום ברשתות

**קודם צריך להשלים את חלק 1.** בכל רשת רושמים את כתובת החזרה בדיוק כמו שהיא:

| רשת | איפה | כתובת החזרה | ל-Vercel |
|---|---|---|---|
| אינסטגרם ופייסבוק | developers.facebook.com | `https://driving-teachers-app.vercel.app/connect/meta/callback` | `META_APP_ID`, `META_APP_SECRET` |
| יוטיוב | console.cloud.google.com, אחרי הפעלת YouTube Data API v3 | `https://driving-teachers-app.vercel.app/connect/google/callback` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| טיקטוק | developers.tiktok.com, עם Login Kit ו-Content Posting API | `https://driving-teachers-app.vercel.app/connect/tiktok/callback` | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` |

- **אינסטגרם:** צריך חשבון מקצועי שמקושר לדף פייסבוק. לחשבון שלך אפשר להתחיל מיד. כדי שמורים אחרים יתחברו צריך אישור של Meta ואימות עסק.
- **יוטיוב:** עד הבדיקה של יוטיוב, כל סרטון שעולה נשאר פרטי. מוסיפים את עצמך כמשתמש בדיקה.
- **טיקטוק:** עד הבדיקה של טיקטוק אפשר רק פוסטים פרטיים, ולכן האפליקציה תציג הודעה ולא תשלח.
- הרשימה המלאה של ההרשאות: `publishing.md`.
- פוסט מתוזמן נשלח רק כשהעריכה במחשב פועלת, ובקובץ `.env.worker` מולאו `APP_URL` ואותו `CRON_SECRET`.

## חלק 6: לפני הפיילוט

- **שרת לעריכה:** Ubuntu 24.04 באירופה, 2 ליבות, 4GB זיכרון ו-40GB דיסק. מעתיקים אליו את `worker/install-server.sh` ומריצים פעם אחת. הסקריפט אומר מה למלא. אחר כך סוגרים את החלון במחשב שלך.
- **מיילים:** כבויים בינתיים לפי החלטתך. כשתרצה: `RESEND_API_KEY`, `MAIL_FROM`, `ADMIN_ALERT_EMAIL`.
- **Vercel Pro** לפני שימוש מסחרי.
- שערי ההשקה: `open-tasks.md`.
