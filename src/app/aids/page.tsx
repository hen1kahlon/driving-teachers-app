import Link from "next/link";
import { FILMS, TOPICS } from "@/lib/video/lessons";

export const metadata = { title: "אמצעי המחשה" };

/** Everything a teacher can show in the car, in one place: the drawing board and all the animations by subject. */
export default function AidsPage() {
  return (
    <main>
      <h1>אמצעי המחשה</h1>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>לוח ציור</h2>
        <p>צמתים, כיכר, רמזורים, תמרורים ורכבים. גוררים, מציירים ומסבירים לתלמיד.</p>
        <Link className="btn" href="/aids/board">פתיחת הלוח</Link>
      </div>
      <h2>המחשות מוכנות לפי נושא</h2>
      {TOPICS.map((t) => (
        <details className="card" key={t.name}>
          <summary>{t.name} <span className="muted">({t.scenes.length})</span></summary>
          <ul className="goals">
            {t.scenes.map((s) => <li key={s}><Link href={`/lessons/${s}?from=aids`}>{FILMS.find((f) => f.scene === s)!.title}</Link></li>)}
          </ul>
        </details>
      ))}
      <Link className="btn secondary" href="/lessons">לפי כרטיס התלמיד</Link>
      <Link className="btn link" href="/home">חזרה לדף הבית</Link>
    </main>
  );
}
