import Link from "next/link";
import { notFound } from "next/navigation";
import { CARDS, FILMS, placeOf, TOPICS, type Vehicle } from "@/lib/video/lessons";
import { NARRATION } from "@/lib/video/narration";
import { SCENE_STAGES } from "@/lib/video/scenes";
import type { SceneId } from "@/lib/video/visuals";
import { LessonFilm } from "./LessonFilm";

type Props = { params: Promise<{ scene: string }>; searchParams: Promise<{ from?: string | string[] }> };
const filmOf = async ({ params }: Props) => {
  const { scene } = await params;
  return FILMS.find((f) => f.scene === scene);
};

export async function generateMetadata(props: Props) {
  return { title: (await filmOf(props))?.title ?? "משימות לימוד" };
}

export default async function LessonPage(props: Props) {
  const film = await filmOf(props);
  if (!film) notFound();
  const vehicle: Vehicle = film.scene.startsWith("m_") ? "moto" : "car", card = CARDS[vehicle].lessons;
  const lesson = card.find((l) => l.scene === film.scene);
  // From the page of all the aids, next and previous stay in the subject. From the student card, in the order of the card.
  const topic = !lesson || (await props.searchParams).from === "aids" ? TOPICS.find((t) => t.scenes.includes(film.scene)) : undefined;
  const order: SceneId[] = topic ? topic.scenes : card.map((l) => l.scene);
  const i = order.indexOf(film.scene), before = order[i - 1], after = order[i + 1];
  const from = topic ? "?from=aids" : "";

  return (
    <main>
      <h1 style={{ marginBottom: 4 }}>{film.title}</h1>
      <p className="muted">{topic || !lesson ? topic?.name : placeOf(vehicle, lesson)}</p>
      {/* The key makes the browser load the next film when moving from goal to goal. */}
      <LessonFilm key={film.scene} src={`/lesson-films/${film.scene}.mp4`} title={film.title} />
      <div className="card">
        <h2 style={{ marginTop: 0 }}>מה רואים</h2>
        <ol style={{ margin: 0, paddingInlineStart: 22 }}>
          {SCENE_STAGES[film.scene].map(([at, words], i) => <li key={at} style={{ marginBottom: 8 }}><strong>{words}</strong><br />{NARRATION[film.scene][i]}</li>)}
        </ol>
      </div>
      <div className="btn-row">
        {before && <Link className="btn secondary" href={`/lessons/${before}${from}`}>הקודמת</Link>}
        {after && <Link prefetch className="btn" href={`/lessons/${after}${from}`}>הבאה</Link>}
      </div>
      <Link className="btn secondary" href="/aids/board">לוח ציור</Link>
      <Link className="btn link" href={topic || !lesson ? "/aids" : `/lessons?${vehicle === "moto" ? "v=moto&" : ""}stage=${encodeURIComponent(lesson.stage)}`}>חזרה לרשימה</Link>
    </main>
  );
}
