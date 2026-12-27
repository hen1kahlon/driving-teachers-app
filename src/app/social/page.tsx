import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { signedInTeacher } from "@/lib/expenses/view";
import { PLATFORM_HE, PROVIDERS, PROVIDER_HE, type Platform } from "@/lib/social/platforms";
import { createClient } from "@/lib/supabase/server";
import { ConfirmPost } from "@/components/ConfirmPost";

export const metadata = { title: "חיבור רשתות חברתיות" };

const ERRORS: Record<string, string> = {
  not_configured: "החיבור לרשת הזו עוד לא הוגדר באפליקציה.",
  denied: "החיבור בוטל או שלא אושרו ההרשאות.",
  bad_state: "החיבור לא הושלם. אפשר להתחיל מחדש.",
  no_accounts: "לא נמצא חשבון לחיבור. באינסטגרם צריך חשבון עסקי המקושר לדף פייסבוק.",
  failed: "החיבור נכשל. אפשר לנסות שוב.",
};

export default async function SocialPage({ searchParams }: { searchParams: Promise<{ error?: string; connected?: string }> }) {
  if (!(await signedInTeacher())) redirect("/login");
  const sp = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.from("social_accounts").select("id, platform, display_name, status").neq("status", "disconnected").order("created_at");
  if (error) throw new Error("social_read_failed"); // not "nothing connected"
  return (
    <main>
      <TestBanner />
      <h1>חיבור רשתות חברתיות</h1>
      {sp.connected && <p className="ok">{sp.connected === "1" ? "חשבון אחד חובר." : "החשבונות חוברו."}</p>}
      {sp.error && <p className="warn">{ERRORS[sp.error] ?? ERRORS.failed}</p>}
      {(data ?? []).map((a) => (
        <div className="card" key={a.id}>
          <div className="row"><strong>{PLATFORM_HE[a.platform as Platform]}</strong><span>{a.display_name}</span></div>
          {a.status === "needs_reconnect" && <p className="warn">צריך לחבר מחדש.</p>}
          <ConfirmPost label="ניתוק" warning="לנתק את החשבון? פוסטים מתוזמנים אליו יבוטלו." action="כן, לנתק" path="/social/disconnect" id={a.id} failed="הניתוק נכשל והחשבון עוד מחובר. אפשר לנסות שוב." />
        </div>
      ))}
      <div className="card">
        {PROVIDERS.map((p) => (
          <div key={p}><a className="btn" href={`/connect/${p}`}>חיבור {PROVIDER_HE[p]}</a></div>
        ))}
        <p className="muted">האפליקציה מקבלת רק הרשאה לפרסם סרטונים שאישרת. אישור הגישה מהרשת נשמר מוצפן, ורק השרת משתמש בו.</p>
      </div>
      <Link className="btn secondary" href="/marketing">חזרה</Link>
    </main>
  );
}
