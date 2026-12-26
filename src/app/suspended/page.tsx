export const metadata = { title: "החשבון מושהה" };

export default function SuspendedPage() {
  return (
    <main>
      <h1>החשבון מושהה</h1>
      <p>הגישה לחשבון הושהתה. הנתונים שלך שמורים. לפרטים אפשר לפנות לתמיכה.</p>
      <form action="/auth/signout" method="post">
        <button className="btn secondary" type="submit">יציאה</button>
      </form>
    </main>
  );
}
