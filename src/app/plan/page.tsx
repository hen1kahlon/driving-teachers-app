import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { signedInTeacher } from "@/lib/expenses/view";
import { qty } from "@/lib/he";
import { minutesLeft, postsLeft } from "@/lib/plans/rules";
import { planState } from "@/lib/plans/usage";
import { createServiceClient } from "@/lib/supabase/server";

export const metadata = { title: "החבילה שלי" };

function Bar({ label, used, total, unit }: { label: string; used: number; total: number; unit: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 100;
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="row"><strong>{label}</strong><span>{Math.round(used)} מתוך {total} {unit}</span></div>
      <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} style={{ background: "#e5e7eb", borderRadius: 6, height: 10 }}>
        <div style={{ width: `${pct}%`, background: pct >= 100 ? "#b91c1c" : "#2563eb", height: 10, borderRadius: 6 }} />
      </div>
    </div>
  );
}

export default async function PlanPage() {
  const teacher = await signedInTeacher();
  if (!teacher) redirect("/login");
  const state = await planState(createServiceClient(), teacher);
  return (
    <main>
      <TestBanner />
      <h1>החבילה שלי</h1>
      {!state ? (
        <p className="warn">לא נמצאה חבילה. אפשר לפנות לתמיכה.</p>
      ) : (
        <>
          <p>החבילה: <strong>{state.planName}</strong>{state.active ? "" : " (המנוי לא פעיל)"}</p>
          <div className="card">
            <h2>השימוש החודש</h2>
            <Bar label="עריכת סרטונים" used={state.used.editSeconds / 60} total={state.limits.editMinutes} unit="דקות" />
            <Bar label="פרסומים מתוזמנים" used={state.used.posts} total={state.limits.posts} unit="פרסומים" />
            <p className="muted">נשאר לך: {qty(minutesLeft(state.limits, state.used), "דקת עריכה אחת", "דקות עריכה")}, {qty(postsLeft(state.limits, state.used), "פרסום אחד", "פרסומים")}. המכסה מתחדשת בתחילת כל חודש.</p>
          </div>
        </>
      )}
      <Link className="btn secondary" href="/home">חזרה</Link>
    </main>
  );
}
