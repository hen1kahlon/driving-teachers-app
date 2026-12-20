import { getRealTeachersOpen } from "@/lib/settings";

export async function TestBanner() {
  const open = await getRealTeachersOpen();
  if (open) return null;
  return (
    <div className="banner" role="status">
      סביבת בנייה: האפליקציה עוד לא פתוחה למורים אמיתיים. להזין רק נתונים מומצאים.
    </div>
  );
}
