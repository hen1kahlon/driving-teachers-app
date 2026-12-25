import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { israelToday } from "@/lib/accountant/period";
import { signedInTeacher } from "@/lib/expenses/view";
import { loadDeadlines } from "@/lib/tax/load";
import { markFiled, unmarkFiled } from "./actions";
import { DeadlinesView } from "./DeadlinesView";

export default async function DeadlinesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const data = await loadDeadlines(teacherId);

  return (
    <main>
      <TestBanner />
      <h1>מועדי דיווח</h1>
      {error && <p className="error" role="alert">השמירה לא הצליחה. נסה/י שוב בעוד רגע.</p>}
      {data ? (
        <DeadlinesView data={data} today={israelToday()} onFiled={markFiled} onUndo={unmarkFiled} />
      ) : (
        <p className="card">לא הצלחנו לטעון את המועדים. אפשר לנסות שוב בעוד רגע, ולוודא שפרטי העסק מלאים בפרופיל.</p>
      )}
      <Link className="btn link" href="/home">חזרה</Link>
    </main>
  );
}
