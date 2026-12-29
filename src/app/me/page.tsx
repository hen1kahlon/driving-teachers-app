import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { Tiles } from "@/components/Tiles";
import { qty } from "@/lib/he";
import { area } from "@/lib/nav";
import { daysLeft, STATUS_HE } from "@/lib/plans/trial";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "אני" };

export default async function MePage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const [{ data: profile, error: profileErr }, { data: sub, error: subErr }, { data: signed }] = await Promise.all([
    supabase.from("teacher_profiles").select("full_name, schools(name)").eq("user_id", teacherId).maybeSingle(),
    supabase.from("subscriptions").select("status, trial_ends_at").eq("user_id", teacherId).maybeSingle(),
    supabase.from("terms_acceptances").select("accepted_at").eq("teacher_id", teacherId).order("accepted_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (profileErr || subErr) throw new Error("me_read_failed"); // not "no profile yet"
  if (!profile) redirect("/onboarding");

  const school = (profile.schools as unknown as { name: string } | null)?.name;
  const left = sub ? daysLeft(sub.trial_ends_at) : 0;

  return (
    <main>
      <TestBanner />
      <h1>{profile.full_name}</h1>
      <div className="card">
        {school && <div className="row"><span>בית ספר</span><strong>{school}</strong></div>}
        {sub && (
          <div className="row">
            <span>מנוי</span>
            <strong>
              {STATUS_HE[sub.status as keyof typeof STATUS_HE]}
              {sub.status === "trial" ? (left === 0 ? ", הסתיימה" : `, ${qty(left, "עוד יום אחד", "ימים נשארו")}`) : ""}
            </strong>
          </div>
        )}
        {sub?.status === "trial" && (
          <p className="muted">
            חודש ראשון חינם, עד {new Date(sub.trial_ends_at).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" })}. לא ביקשנו כרטיס אשראי, ושום דבר לא יחויב בלי שתאשר/י.
          </p>
        )}
      </div>
      <Tiles tiles={area("me").tiles} />
      <Link className="btn secondary" href="/terms">תקנון ותנאי שימוש</Link>
      {signed && <p className="muted">אישרת את התקנון ב-{new Date(signed.accepted_at).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" })}.</p>}
      <Link className="btn secondary" href="/privacy">איך שומרים על המידע שלך</Link>
      <form action="/auth/signout" method="post">
        <button className="btn secondary" type="submit">יציאה</button>
      </form>
    </main>
  );
}
