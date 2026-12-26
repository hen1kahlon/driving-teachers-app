import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { qty } from "@/lib/he";
import { grantState } from "@/lib/support/grant";
import { loadDigest } from "@/lib/digest/load";
import { logEvent } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "דף הבית" };

const STATUS_HE = { trial: "תקופת ניסיון", active: "פעיל", canceled: "בוטל" } as const;

export default async function Home({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const [{ data: profile, error: profileErr }, { data: sub, error: subErr }] = await Promise.all([
    supabase.from("teacher_profiles").select("full_name, report_period_months, business_type, schools(name)").eq("user_id", teacherId).maybeSingle(),
    supabase.from("subscriptions").select("status, trial_ends_at").eq("user_id", teacherId).maybeSingle(),
  ]);
  if (profileErr || subErr) throw new Error("home_read_failed"); // not "no profile yet"
  if (!profile) redirect("/onboarding");
  if (!profile.business_type) redirect("/profile");

  // A failed check must not say "all is well", and must not take the whole menu down with it either.
  const digest = await loadDigest(teacherId, profile.report_period_months).catch(() => {
    logEvent({ event: "home.digest", status: "failed" });
    return null;
  });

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
              {sub.status === "trial" && daysLeft !== null ? (daysLeft === 0 ? ", הסתיימה" : `, ${qty(daysLeft, "עוד יום אחד", "ימים נשארו")}`) : ""}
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
      <div className="card">
        <h2>מה צריך תשומת לב</h2>
        {digest === null ? (
          <p className="warn" role="alert">לא הצלחנו לבדוק עכשיו מה מחכה לך. אפשר לרענן את הדף בעוד רגע.</p>
        ) : digest.length === 0 ? (
          <p className="ok">הכול מסודר. אין מסמכים חסרים ואין משהו שמחכה לך.</p>
        ) : (
          <ul>
            {digest.map((d) => (
              <li key={d.key} className={d.level === "action" ? "" : "muted"}>
                <Link href={d.href}>{d.text}</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Link className="btn" href="/income">דוחות הכנסות</Link>
      <Link className="btn" href="/expenses">הוצאות: קבלות וחשבוניות</Link>
      <Link className="btn" href="/vat">דוח המע&quot;מ שלי</Link>
      <Link className="btn" href="/deadlines">מועדי דיווח</Link>
      <Link className="btn" href="/leads">פניות</Link>
      <Link className="btn" href="/lessons">משימות לימוד</Link>
      <Link className="btn" href="/aids">אמצעי המחשה ולוח ציור</Link>
      <Link className="btn" href="/videos">סרטונים</Link>
      <Link className="btn" href="/social">חיבור רשתות</Link>
      <Link className="btn" href="/plan">החבילה שלי</Link>
      <Link className="btn" href="/report">איך העסק שלי</Link>
      <Link className="btn" href="/accountant">חבילה לרואה החשבון</Link>
      <Link className="btn secondary" href="/support">עזרה מהתמיכה</Link>
      <div className="card">
        <h2>בקרוב</h2>
        <p className="muted">עוזר אישי.</p>
      </div>
      <Link className="btn secondary" href="/profile">עריכת פרופיל</Link>
      <form action="/auth/signout" method="post">
        <button className="btn link" type="submit">יציאה</button>
      </form>
    </main>
  );
}
