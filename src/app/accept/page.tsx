import Link from "next/link";
import { redirect } from "next/navigation";
import { TermsText } from "@/components/TermsText";
import { createClient } from "@/lib/supabase/server";
import { TERMS_VERSION } from "@/lib/terms";
import { AcceptForm } from "./AcceptForm";

export const metadata = { title: "אישור התקנון" };

/** Every teacher passes here once for each version of the terms, before anything else (src/proxy.ts). */
export default async function AcceptPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");
  const { data: signed } = await supabase.from("terms_acceptances").select("id").eq("teacher_id", teacherId).eq("version", TERMS_VERSION).maybeSingle();
  if (signed) redirect("/home");

  return (
    <main>
      <h1>אישור התקנון</h1>
      <p>לפני שמתחילים, צריך לקרוא את התקנון ולאשר אותו. האישור נמצא בסוף העמוד.</p>
      <p className="muted">נוסח {TERMS_VERSION}. זאת טיוטה, עד לבדיקה של עורך דין.</p>
      <TermsText />
      <AcceptForm version={TERMS_VERSION} />
      <Link className="btn link" href="/privacy" target="_blank">איך שומרים על המידע שלך</Link>
      <form action="/auth/signout" method="post">
        <button className="btn secondary" type="submit">לא עכשיו, יציאה</button>
      </form>
    </main>
  );
}
