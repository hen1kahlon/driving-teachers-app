import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { createClient } from "@/lib/supabase/server";
import { NewPassword } from "./NewPassword";

export const metadata = { title: "סיסמה חדשה" };

/** Reached from the link in the "forgot my password" mail, which signs in first (/auth/callback). */
export default async function NewPasswordPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  return (
    <main>
      <TestBanner />
      <h1>בחירת סיסמה חדשה</h1>
      <p className="muted">אחרי השמירה נצא מהחשבון בכל מכשיר אחר.</p>
      <NewPassword email={data.claims.email ?? ""} />
    </main>
  );
}
