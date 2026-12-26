import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { MONTH_HE } from "@/lib/expenses/messages";
import { signedInTeacher } from "@/lib/expenses/view";
import { scanMonthChoices } from "@/lib/scan/month";
import { ScanExpenses } from "./ScanExpenses";

export const metadata = { title: "צילום קבלות" };

export default async function ScanPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const choices = scanMonthChoices().map((m) => ({ value: m, label: MONTH_HE(m) }));
  const initial = choices.some((c) => c.value === month) ? month! : choices[0].value;

  return (
    <main>
      <TestBanner />
      <h1>צילום קבלות</h1>
      <p className="muted">
        מצלמים קבלה אחרי קבלה. אנחנו מוצאים את הדף, מיישרים אותו ומנקים צללים, ואת כל השאר עושה הקריאה האוטומטית.
      </p>
      <ScanExpenses months={choices} initialMonth={initial} />
      <Link className="btn link" href="/expenses">חזרה להוצאות</Link>
    </main>
  );
}
