# עריכת סרטון על המחשב שלך (Windows), בלי אפליקציה ובלי שרת

הכלי לוקח סרטון אחד, מתמלל, חותך שתיקות, מוסיף כתוביות, המחשות (תמרורים) וכרטיס סיום, ושומר קובץ חדש ליד המקור.

## הכנה, פעם אחת
1. פותחים PowerShell (חיפוש "PowerShell" בתפריט התחל) ומתקינים: 
   `winget install OpenJS.NodeJS.LTS` ואז `winget install Gyan.FFmpeg` ואז `winget install Git.Git`. סוגרים ופותחים PowerShell מחדש.
2. מורידים את הגופן Heebo מ-fonts.google.com/specimen/Heebo ושמים את הקבצים בתיקייה `worker\fonts` בתוך תיקיית הפרויקט.
3. חשבון OpenAI: platform.openai.com, טוענים 5 דולר ובהגדרות מגדירים תקרת הוצאה חודשית, ויוצרים מפתח.
4. במפתח אל תשתף אותו עם אף אחד, גם לא איתי. מכניסים אותו בעצמך בפקודה: `$env:OPENAI_API_KEY="המפתח"`.

## כל פעם שרוצים לערוך
```
cd תיקיית-הפרויקט
npx tsx worker/edit-file.ts "C:\Users\...\הסרטון.mp4" --name "חן" --city "אשקלון" --phone "050-3250150"
```
אפשרויות: `--style clean` או `colorful` או `minimal`, ו-`--no-visuals` בלי המחשות.
התוצאה: `הסרטון.edited.mp4` באותה תיקייה. עלות תמלול: חצי סנט עד שניים לדקה.
