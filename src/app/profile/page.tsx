import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { loadProfilePage } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm } from "./ProfileForm";

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const { values, schools, exists } = await loadProfilePage(teacherId);
  if (!exists) redirect("/onboarding");

  return (
    <main>
      <TestBanner />
      <h1>הפרופיל שלי</h1>
      <ProfileForm initial={values} schools={schools} submitLabel="שמירה" />
      <Link className="btn link" href="/home">חזרה</Link>
    </main>
  );
}
