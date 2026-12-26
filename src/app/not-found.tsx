import Link from "next/link";

export default function NotFound() {
  return (
    <main>
      <h1>הדף לא נמצא</h1>
      <p>אולי הקישור ישן, או שמה שחיפשת כבר נמחק.</p>
      <Link className="btn" href="/home">לדף הבית</Link>
    </main>
  );
}
