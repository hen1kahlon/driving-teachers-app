import Link from "next/link";
import { Tiles } from "@/components/Tiles";
import { area } from "@/lib/nav";
import { FILMS, TOPICS } from "@/lib/video/lessons";

export const metadata = { title: "לשיעור" };

/** Everything a teacher can show in the car, in one place: the drawing board and all the animations by subject. */
export default function AidsPage() {
  return (
    <main>
      <h1>לשיעור</h1>
      <Tiles tiles={area("lesson").tiles} />
      <h2>המחשות מוכנות לפי נושא</h2>
      {TOPICS.map((t) => (
        <details className="card" key={t.name}>
          <summary>{t.name} <span className="muted">({t.scenes.length})</span></summary>
          <ul className="goals">
            {t.scenes.map((s) => <li key={s}><Link href={`/lessons/${s}?from=aids`}>{FILMS.find((f) => f.scene === s)!.title}</Link></li>)}
          </ul>
        </details>
      ))}
    </main>
  );
}
