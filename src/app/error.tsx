"use client";

/** Shown when a page could not be loaded. A full reload, so the server is really asked again. */
export default function ErrorPage() {
  return (
    <main>
      <h1>משהו השתבש</h1>
      <p role="alert">לא הצלחנו לטעון את הדף. הנתונים שלך שמורים, וזו לא בעיה במה שהעלית.</p>
      <button className="btn" type="button" onClick={() => window.location.reload()}>ניסיון נוסף</button>
      <a className="btn secondary" href="/home">לדף הבית</a>
      <p className="muted">אם זה חוזר, אפשר לפנות לתמיכה ולספר באיזה דף זה קרה.</p>
    </main>
  );
}
