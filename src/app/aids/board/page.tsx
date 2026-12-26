import Link from "next/link";
import { DrawingBoard } from "./DrawingBoard";

export const metadata = { title: "לוח ציור" };

export default function BoardPage() {
  return (
    <main>
      <h1>לוח ציור</h1>
      <p className="muted">בוחרים כביש, מוסיפים רכבים ותמרורים, גוררים למקום ומציירים חצים. הנקודה הכחולה מסובבת.</p>
      <DrawingBoard />
      <p className="muted">הלוח האחרון נשמר רק במכשיר הזה.</p>
      <Link className="btn secondary" href="/aids">לכל אמצעי ההמחשה</Link>
    </main>
  );
}
