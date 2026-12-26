import { sourceFrom } from "@/lib/leads/rules";
import { createServiceClient } from "@/lib/supabase/server";
import { LeadForm } from "./LeadForm";

export const metadata = { title: "השארת פרטים ללימודי נהיגה", robots: { index: false } };

/** The same words for a closed page and for an address that never existed. */
function Closed() {
  return (
    <main>
      <h1>הדף לא זמין כרגע</h1>
      <p>אי אפשר להשאיר כאן פרטים עכשיו. כדאי לפנות ישירות למורה ששלח/ה לך את הקישור.</p>
    </main>
  );
}

export default async function LeadPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; sent?: string; e?: string }> }) {
  const { slug } = await params;
  const q = await searchParams;
  if (!/^[a-f0-9]{10}$/.test(slug)) return <Closed />;
  const svc = createServiceClient();
  const { data: page, error } = await svc.from("lead_pages").select("teacher_id, enabled, retention_days").eq("slug", slug).maybeSingle();
  if (error) throw new Error("lead_page_read_failed");
  if (!page?.enabled) return <Closed />;
  const { data: profile } = await svc.from("teacher_profiles").select("full_name, schools(name)").eq("user_id", page.teacher_id).maybeSingle();
  const who = (profile?.schools as unknown as { name: string } | null)?.name ?? profile?.full_name ?? "מורה לנהיגה";

  if (q.sent) {
    return (
      <main>
        <h1>תודה!</h1>
        <p role="status">הפרטים נשלחו ל{who}. יחזרו אליך בוואטסאפ או בטלפון בהקדם.</p>
      </main>
    );
  }
  return (
    <main>
      <h1>רוצים ללמוד נהיגה?</h1>
      <p>השאירו פרטים ו{who} יחזור אליכם.</p>
      <LeadForm slug={slug} source={sourceFrom(q.s)} retentionDays={page.retention_days} initialError={q.e} />
    </main>
  );
}
