import Link from "next/link";
import { DrawingBoard } from "./DrawingBoard";

export const metadata = { title: "לוח ציור" };

export default function BoardPage() {
  return (
    <main>
      <h1>לוח ציור</h1>
      <DrawingBoard />
      <h2>איך זה עובד</h2>
      <p className="muted">בוחרים כביש, מוסיפים רכבים ותמרורים וגוררים למקום. הנקודה הכחולה מסובבת: תמרור נשאר ישר, והחץ למרגלותיו מראה למי הוא מיועד. </p>
      <p className="muted">מציירים חץ מכל רכב, או בוחרים לכל רכב איתות ולוחצים "חצים לפי האיתות". אחר כך לוחצים על הכפתור הירוק. בצומת ובמעגל תנועה הרכבים נוסעים לפי זכות הקדימה, ומתחת ללוח כתוב למה כל אחד עובר ראשון. מצב שהתקנות לא מכריעות בו לא מופעל, והלוח מסביר למה.</p>
      <p className="muted">הלוח האחרון נשמר רק במכשיר הזה.</p>
      <Link className="btn secondary" href="/aids">לכל אמצעי ההמחשה</Link>
    </main>
  );
}
