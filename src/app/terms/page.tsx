import Link from "next/link";
import { TermsText } from "@/components/TermsText";
import { TERMS_VERSION } from "@/lib/terms";

export const metadata = { title: "תקנון ותנאי שימוש" };

export default function Terms() {
  return (
    <main>
      <h1>תקנון ותנאי שימוש</h1>
      <p className="muted">טיוטה, נוסח {TERMS_VERSION}. הנוסח הסופי ייקבע אחרי בדיקה של עורך דין ולפני הפתיחה למורים.</p>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>בקצרה</h2>
        <ul>
          <li>האפליקציה עוזרת לעשות סדר. היא לא רואה חשבון, לא יועץ מס ולא עורך דין.</li>
          <li>מחשב יכול לטעות. בודקים את המספרים לפני שמגישים, שולחים או מפרסמים.</li>
          <li>לרואה החשבון נשלח רק מה שהמורה אישר. לדיווח לרשויות האפליקציה מכינה את הנתונים, והמורה מגיש.</li>
          <li>האחריות לנתונים, לדיווח לרשויות, לתוכן שמפרסמים ולשיעור עצמו היא של המורה.</li>
          <li>המידע שלך נשאר שלך, ושום דבר לא נשלח ולא מתפרסם בלי אישור שלך.</li>
        </ul>
        <p className="muted">התקציר הוא לנוחות. מה שמחייב הוא הסעיפים שלמטה.</p>
      </div>
      <TermsText />
      <Link className="btn secondary" href="/privacy">איך שומרים על המידע שלך</Link>
      <Link className="btn link" href="/">חזרה</Link>
    </main>
  );
}
