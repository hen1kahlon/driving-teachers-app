import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { Tiles } from "@/components/Tiles";
import { qty } from "@/lib/he";
import { grantState } from "@/lib/support/grant";
import { loadDigest } from "@/lib/digest/load";
import { logEvent } from "@/lib/log";
import { area } from "@/lib/nav";
import { daysLeft } from "@/lib/plans/trial";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "דף הבית" };

/** The four most used. The rest are one tap away, in the bar. */
const HOME_MONEY = ["/expenses/scan", "/income", "/deadlines", "/accountant"];

export default async function Home({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const [{ data: profile, error: profileErr }, { data: sub, error: subErr }] = await Promise.all([
    supabase.from("teacher_profiles").select("full_name, report_period_months, business_type").eq("user_id", teacherId).maybeSingle(),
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

  const left = sub?.status === "trial" ? daysLeft(sub.trial_ends_at) : null;
  // The first thing that waits for the teacher gets the big card, and the rest go under it.
  const first = digest?.find((d) => d.level === "action");
  const rest = digest?.filter((d) => d !== first) ?? [];

  return (
    <main>
      <TestBanner />
      <h1 style={{ marginBottom: 0 }}>שלום {profile.full_name.split(" ")[0]}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{new Date().toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Jerusalem" })}</p>
      {saved && <p className="ok" role="status">הפרטים נשמרו.</p>}
      {supportActive && (
        <div className="card">
          <p className="warn"><strong>התמיכה מחוברת לחשבון שלך (קריאה בלבד).</strong></p>
          <Link className="btn" href="/support">ביטול הגישה</Link>
        </div>
      )}
      {digest === null ? (
        <p className="warn card" role="alert">לא הצלחנו לבדוק עכשיו מה מחכה לך. אפשר לרענן את הדף בעוד רגע.</p>
      ) : first ? (
        <section className="hero" aria-labelledby="waiting">
          <h2 id="waiting">מחכה לך</h2>
          <p>{first.text}</p>
          <Link href={first.href}>לטיפול</Link>
        </section>
      ) : digest.length === 0 ? (
        <section className="hero" aria-labelledby="waiting">
          <h2 id="waiting">מחכה לך</h2>
          <p>הכול מסודר. אין מסמכים חסרים ואין משהו שמחכה לך.</p>
        </section>
      ) : null}
      {rest.length > 0 && (
        <section className="card">
          <h2 style={{ marginTop: 0 }}>{first ? "עוד דברים" : "כדאי לשים לב"}</h2>
          <ul className="goals">
            {rest.map((d) => <li key={d.key}><Link href={d.href}>{d.text}</Link></li>)}
          </ul>
        </section>
      )}
      {left !== null && left <= 7 && (
        <p className="notice">
          {left === 0 ? "תקופת הניסיון הסתיימה." : `תקופת הניסיון מסתיימת בקרוב: ${qty(left, "עוד יום אחד", "ימים נשארו")}.`} <Link href="/plan">החבילה שלי</Link>
        </p>
      )}
      <h2>כספים</h2>
      <Tiles tiles={area("money").tiles.filter((t) => HOME_MONEY.includes(t.href))} />
      <h2>לשיעור</h2>
      <Tiles tiles={area("lesson").tiles} />
      <h2>שיווק</h2>
      <Tiles tiles={area("marketing").tiles.slice(0, 2)} />
    </main>
  );
}
