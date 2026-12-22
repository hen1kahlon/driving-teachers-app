import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { grantState } from "@/lib/support/grant";
import { israelToday, lastCompletedPeriod, periodLabel } from "@/lib/accountant/period";
import { createClient } from "@/lib/supabase/server";

const STATUS_HE = { trial: "תקופת ניסיון", active: "פעיל", canceled: "בוטל" } as const;

export default async function Home({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const [{ data: profile }, { data: sub }] = await Promise.all([
    supabase.from("teacher_profiles").select("full_name, report_period_months, schools(name)").eq("user_id", teacherId).maybeSingle(),
    supabase.from("subscriptions").select("status, trial_ends_at").eq("user_id", teacherId).maybeSingle(),
  ]);
  if (!profile) redirect("/onboarding");

  // Reminder: the last period that ended has no package yet, or it is ready but not sent.
  const due = lastCompletedPeriod(israelToday(), profile.report_period_months);
  const { data: duePackages } = await supabase
    .from("accountant_packages")
    .select("status")
    .eq("period_start", due.start)
    .eq("period_end", due.end);
  const dueState = !duePackages?.length ? "missing" : duePackages.some((p) => p.status === "sent") ? "done" : "unsent";

  const { data: lastGrant } = await supabase
    .from("support_grants")
    .select("code_expires_at, redeemed_at, access_expires_at, revoked_at")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const supportActive = lastGrant ? grantState(lastGrant) === "active" : false;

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
      {supportActive && (
        <div className="card">
          <p className="warn"><strong>התמיכה מחוברת לחשבון שלך (קריאה בלבד).</strong></p>
          <Link className="btn" href="/support">ביטול הגישה</Link>
        </div>
      )}
      {dueState !== "done" && (
        <div className="card">
          <h2>הגיע הזמן לרואה החשבון</h2>
          <p>
            {dueState === "missing"
              ? `התקופה ${periodLabel(due)} הסתיימה. כדאי לבדוק שהכול נקלט ולהכין חבילה.`
              : `החבילה של ${periodLabel(due)} מוכנה ועוד לא נשלחה.`}
          </p>
          <Link className="btn" href={`/accountant?start=${due.start}`}>לחבילה לרואה החשבון</Link>
        </div>
      )}
      <Link className="btn" href="/income">דוחות הכנסות</Link>
      <Link className="btn" href="/expenses">הוצאות: קבלות וחשבוניות</Link>
      <Link className="btn" href="/accountant">חבילה לרואה החשבון</Link>
      <Link className="btn secondary" href="/support">עזרה מהתמיכה</Link>
      <div className="card">
        <h2>בקרוב</h2>
        <p className="muted">עוזר אישי, וסרטונים וקידום.</p>
      </div>
      <Link className="btn secondary" href="/profile">עריכת פרופיל</Link>
      <form action="/auth/signout" method="post">
        <button className="btn link" type="submit">יציאה</button>
      </form>
    </main>
  );
}
