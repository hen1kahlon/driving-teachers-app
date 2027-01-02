import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { loadProfilePage } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm } from "./ProfileForm";

export const metadata = { title: "הפרופיל שלי" };

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const { values, masks, schools, exists, complete } = await loadProfilePage(teacherId);
  if (!exists) redirect("/onboarding");

  return (
    <main>
      <TestBanner />
      <h1>הפרופיל שלי</h1>
      {!complete && <p className="banner" role="status">חסרים פרטים על העסק. צריך להשלים אותם כדי להמשיך.</p>}
      <ProfileForm initial={values} masks={masks} schools={schools} submitLabel="שמירה" />
      {complete && <Link className="btn link" href="/me">חזרה</Link>}
    </main>
  );
}
