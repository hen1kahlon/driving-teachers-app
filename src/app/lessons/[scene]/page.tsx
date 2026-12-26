import Link from "next/link";
import { notFound } from "next/navigation";
import { LESSONS, STAGES_OF_CARD, stageOf } from "@/lib/video/lessons";
import { SCENE_STAGES } from "@/lib/video/scenes";

type Props = { params: Promise<{ scene: string }> };
const at = async ({ params }: Props) => {
  const { scene } = await params;
  return LESSONS.findIndex((l) => l.scene === scene);
};

export async function generateMetadata(props: Props) {
  return { title: LESSONS[await at(props)]?.title ?? "משימות לימוד" };
}

export default async function LessonPage(props: Props) {
  const i = await at(props);
  const lesson = LESSONS[i];
  if (!lesson) notFound();
  const before = LESSONS[i - 1], after = LESSONS[i + 1];

  return (
    <main>
      <h1 style={{ marginBottom: 4 }}>{lesson.title}</h1>
      <p className="muted">שלב {lesson.stage}: {STAGES_OF_CARD[stageOf(lesson.stage)]} · פרק {lesson.chapter} · משימה {lesson.n}</p>
      {/* The key makes the browser load the next film when moving from goal to goal. */}
      <video key={lesson.scene} className="lesson-film" src={`/lesson-films/${lesson.scene}.mp4`} aria-label={`המחשה: ${lesson.title}`} autoPlay muted loop playsInline controls />
      <div className="card">
        <h2 style={{ marginTop: 0 }}>מה רואים</h2>
        <ol style={{ margin: 0, paddingInlineStart: 22 }}>
          {SCENE_STAGES[lesson.scene].map(([from, words]) => <li key={from}>{words}</li>)}
        </ol>
      </div>
      <div className="btn-row">
        {before && <Link className="btn secondary" href={`/lessons/${before.scene}`}>הקודמת</Link>}
        {after && <Link className="btn" href={`/lessons/${after.scene}`}>הבאה</Link>}
      </div>
      <Link className="btn link" href={`/lessons?stage=${encodeURIComponent(lesson.stage)}`}>חזרה לרשימה</Link>
    </main>
  );
}
