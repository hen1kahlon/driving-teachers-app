import Link from "next/link";
import { LESSONS, STAGES_OF_CARD, stageOf, type StageOfCard } from "@/lib/video/lessons";

export const metadata = { title: "משימות לימוד" };

/** The goals of the student card, one stage at a time. No student names and no progress: only what is taught. */
export default async function LessonsPage({ searchParams }: { searchParams: Promise<{ stage?: string | string[] }> }) {
  const stage = stageOf((await searchParams).stage);
  const goals = LESSONS.filter((l) => l.stage === stage);
  const chapters = [...new Set(goals.map((l) => l.chapter))];

  return (
    <main>
      <h1>משימות לימוד</h1>
      <p className="muted">המשימות של כרטיס התלמיד, לרכב אוטומטי. לחיצה על משימה פותחת המחשה.</p>
      <nav className="tabs" aria-label="שלבים">
        {(Object.keys(STAGES_OF_CARD) as StageOfCard[]).map((s) => (
          <Link key={s} href={`/lessons?stage=${encodeURIComponent(s)}`} aria-current={s === stage ? "page" : undefined}>
            שלב {s} <small>{STAGES_OF_CARD[s]}</small>
          </Link>
        ))}
      </nav>
      {chapters.map((c) => (
        <section className="card" key={c}>
          <h2 style={{ marginTop: 0 }}>פרק {c}</h2>
          <ul className="goals">
            {goals.filter((l) => l.chapter === c).map((l) => (
              <li key={l.scene}>
                <Link href={`/lessons/${l.scene}`}><span className="muted">{l.n}.</span> {l.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Link className="btn" href="/aids/board">לוח ציור</Link>
      <Link className="btn secondary" href="/home">חזרה לדף הבית</Link>
    </main>
  );
}
