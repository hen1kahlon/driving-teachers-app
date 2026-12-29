import Link from "next/link";
import { CARDS, stageOf, vehicleOf, type StageOfCard, type Vehicle } from "@/lib/video/lessons";

export const metadata = { title: "משימות לימוד" };

/** The goals of the student card, one stage at a time. No student names and no progress: only what is taught. */
export default async function LessonsPage({ searchParams }: { searchParams: Promise<{ stage?: string | string[]; v?: string | string[] }> }) {
  const asked = await searchParams;
  const stage = stageOf(asked.stage), vehicle = vehicleOf(asked.v), card = CARDS[vehicle];
  const goals = card.lessons.filter((l) => l.stage === stage);
  const to = (v: Vehicle, s: StageOfCard) => `/lessons?${v === "moto" ? "v=moto&" : ""}stage=${encodeURIComponent(s)}`;
  const chapters = [...new Set(goals.map((l) => l.chapter))];

  return (
    <main>
      <h1>משימות לימוד</h1>
      <nav className="tabs" aria-label="כלי הרכב">
        {(Object.keys(CARDS) as Vehicle[]).map((v) => <Link key={v} href={to(v, "א")} aria-current={v === vehicle ? "page" : undefined}>{CARDS[v].name}</Link>)}
      </nav>
      <p className="muted">המשימות של כרטיס התלמיד, {card.about}. לחיצה על משימה פותחת המחשה עם הסבר בקול.</p>
      <nav className="tabs" aria-label="שלבים">
        {(Object.keys(card.stages) as StageOfCard[]).map((s) => (
          <Link key={s} href={to(vehicle, s)} aria-current={s === stage ? "page" : undefined}>
            שלב {s} <small>{card.stages[s]}</small>
          </Link>
        ))}
      </nav>
      {chapters.map((c) => (
        <section className="card" key={c}>
          {c && <h2 style={{ marginTop: 0 }}>פרק {c}</h2>}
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
      <Link className="btn secondary" href="/aids">חזרה</Link>
    </main>
  );
}
