import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { createClient } from "@/lib/supabase/server";

const STATUS_HE = { trial: "תקופת ניסיון", active: "פעיל", canceled: "בוטל" } as const;

export default async function Home({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const [{ data: profile }, { data: sub }] = await Promise.all([
    supabase.from("teacher_profiles").select("full_name, schools(name)").eq("user_id", teacherId).maybeSingle(),
    supabase.from("subscriptions").select("status, trial_ends_at").eq("user_id", teacherId).maybeSingle(),
  ]);
  if (!profile) redirect("/onboarding");

  const daysLeft = sub ? Math.max(0, Math.ceil((new Date(sub.trial_ends_at).getTime() - Date.now()) / 86_400_000)) : null;
  const school = (profile.schools as unknown as { name: string } | null)?.name;

  return (
    <main>
      <TestBanner />
      <h1>שלום {profile.full_name.split(" ")[0]}</h1>
      {saved && <p className="ok" role="status">הפרטים נשמרו.</p>}
      <div className="card">
        {school && <div className="row"><span>בית ספר</span><strong>{school}</strong></div>}
        {sub && (
          <div className="row">
            <span>מנוי</span>
            <strong>
              {STATUS_HE[sub.status as keyof typeof STATUS_HE]}
              {sub.status === "trial" && daysLeft !== null ? `, עוד ${daysLeft} ימים` : ""}
            </strong>
          </div>
        )}
        {sub?.status === "trial" && (
          <p className="muted">
            חודש ראשון חינם, עד {new Date(sub.trial_ends_at).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" })}. לא ביקשנו כרטיס אשראי, ושום דבר לא יחויב בלי שתאשר/י.
          </p>
        )}
      </div>
      <Link className="btn" href="/income">דוחות הכנסות</Link>
      <Link className="btn" href="/expenses">הוצאות: קבלות וחשבוניות</Link>
      <div className="card">
        <h2>בקרוב</h2>
        <p className="muted">צילום קבלות ישירות מהאפליקציה, וחבילה לרואה החשבון.</p>
      </div>
      <Link className="btn secondary" href="/profile">עריכת פרופיל</Link>
      <form action="/auth/signout" method="post">
        <button className="btn link" type="submit">יציאה</button>
      </form>
    </main>
  );
}
