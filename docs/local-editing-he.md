# עריכת סרטון אחד על המחשב (Windows), בלי האפליקציה

הכלי לוקח קובץ וידאו אחד, מתמלל, חותך שתיקות, מוסיף כתוביות, המחשות (תמרורים) וכרטיס סיום, ושומר קובץ חדש ליד המקור.

כדי לערוך סרטונים שהועלו לאפליקציה, משתמשים ב-`worker\start.cmd` (ראו `setup-guide-he.md`, חלק 4).

## הכנה, פעם אחת
1. ב-PowerShell מתקינים: `winget install OpenJS.NodeJS.LTS`, אחריו `winget install Gyan.FFmpeg`, ואחריו `winget install Git.Git`. סוגרים ופותחים מחדש.
2. הגופן, מפתח התמלול וקובץ `.env.worker`: לפי `setup-guide-he.md`, חלק 4. כאן לא צריך את המפתח של Supabase.

## כל פעם שרוצים לערוך
מתוך תיקיית הפרויקט:

```powershell
npm run edit:file -- "C:\path\video.mp4" --name "מורה לדוגמה" --city "אשקלון" --phone "050-1234567"
```

אפשרויות: `--style clean` או `colorful` או `minimal`, ו-`--no-visuals` בלי המחשות. עם `--transcript קובץ` משתמשים בתמלול שכבר נשמר ולא משלמים שוב.

התוצאה: קובץ עם הסיומת `.edited.mp4` באותה תיקייה.
