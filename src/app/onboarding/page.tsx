import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { ProfileForm } from "@/app/profile/ProfileForm";
import { loadProfilePage } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "פרטי העסק" };

export default async function Onboarding() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const { values, schools, exists } = await loadProfilePage(teacherId);
  if (exists) redirect("/home");

  return (
    <main>
      <TestBanner />
      <h1>כמה פרטים ומתחילים</h1>
      <p className="muted">לוקח כמה דקות. כדאי להכין תעודת עוסק והודעת מקדמות ממס הכנסה. אפשר לשנות הכול אחר כך.</p>
      <ProfileForm initial={values} schools={schools} submitLabel="שמירה והמשך" />
    </main>
  );
}
