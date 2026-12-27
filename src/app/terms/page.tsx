import Link from "next/link";
import { TERMS, TERMS_VERSION } from "@/lib/terms";

export const metadata = { title: "תנאי שימוש" };

export default function Terms() {
  return (
    <main>
      <h1>תנאי שימוש</h1>
      <p className="muted">טיוטה, נוסח {TERMS_VERSION}. הנוסח הסופי ייקבע אחרי בדיקה של עורך דין ולפני הפתיחה למורים.</p>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>בקצרה</h2>
        <ul>
          <li>האפליקציה עוזרת לעשות סדר. היא לא רואה חשבון, לא יועץ מס ולא עורך דין.</li>
          <li>מחשב יכול לטעות. בודקים את המספרים לפני שמגישים, שולחים או מפרסמים.</li>
          <li>האחריות לדיווח לרשויות, לתוכן שמפרסמים ולשיעור עצמו היא של המורה.</li>
          <li>המידע שלך נשאר שלך, ושום דבר לא נשלח ולא מתפרסם בלי אישור שלך.</li>
        </ul>
        <p className="muted">התקציר הוא לנוחות. מה שמחייב הוא הסעיפים שלמטה.</p>
      </div>
      {TERMS.map(({ title, points }, i) => (
        <section className="card" key={title}>
          <h2 style={{ marginTop: 0 }}>{i + 1}. {title}</h2>
          {points.map((p, j) => <p key={p}>{i + 1}.{j + 1}. {p}</p>)}
        </section>
      ))}
      <Link className="btn secondary" href="/privacy">איך שומרים על המידע שלך</Link>
      <Link className="btn link" href="/">חזרה</Link>
    </main>
  );
}
