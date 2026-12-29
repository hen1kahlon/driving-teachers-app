import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { getAppName } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";

export default async function Landing() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) redirect("/home");

  const appName = await getAppName();
  return (
    <main>
      <TestBanner />
      <h1>{appName}</h1>
      <p>ההכנסות וההוצאות שלך מגיעות לרואה החשבון מסודרות, בלי לחפש חשבוניות.</p>
      <p className="muted">חודש ראשון חינם. בלי כרטיס אשראי.</p>
      <Link className="btn" href="/login?mode=signup">הרשמה</Link>
      <Link className="btn secondary" href="/login">כבר רשום? כניסה</Link>
      <Link className="btn link" href="/privacy">איך שומרים על המידע שלך</Link>
      <Link className="btn link" href="/terms">תקנון ותנאי שימוש</Link>
    </main>
  );
}
