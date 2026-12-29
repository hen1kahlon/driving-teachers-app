import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { TestBanner } from "@/components/TestBanner";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "../guard";
import { saveSettings } from "../actions";

export const metadata = { title: "הגדרות כלליות" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").select("key, value").in("key", ["app_name", "monthly_price", "trial_days", "default_report_period_months"]);
  if (error) throw new Error("settings_read_failed"); // an empty form could be saved over the real settings
  const v = Object.fromEntries(data.map((r) => [r.key, r.value]));
  return (
    <main>
      <TestBanner />
      <h1>הגדרות כלליות</h1>
      {sp.saved && <p className="ok" role="status">נשמר.</p>}
      {sp.error === "failed" && <p className="error" role="alert">השמירה לא הושלמה. כדאי לבדוק מה מופיע כאן ולשמור שוב.</p>}
      {sp.error && sp.error !== "failed" && <p className="error" role="alert">ערך לא תקין, ושום דבר לא נשמר. שם עד 60 תווים, מחיר 0 עד 10,000, ימי ניסיון 0 עד 365, תקופת דיווח 1 עד 12 חודשים.</p>}
      <form action={saveSettings} className="card">
        <label>שם האפליקציה<input name="app_name" defaultValue={String(v.app_name ?? "")} maxLength={60} required /></label>
        <label>מחיר חודשי (ריק = עוד לא הוחלט)<input name="monthly_price" inputMode="decimal" defaultValue={v.monthly_price === null || v.monthly_price === undefined ? "" : String(v.monthly_price)} /></label>
        <label>ימי ניסיון<input name="trial_days" inputMode="numeric" defaultValue={String(v.trial_days ?? 30)} required /></label>
        <label>תקופת דיווח ברירת מחדל לרואה חשבון (חודשים)<input name="default_report_period_months" inputMode="numeric" defaultValue={String(v.default_report_period_months ?? 2)} required /></label>
        <SubmitButton pendingText="שומר...">שמירה</SubmitButton>
      </form>
      <p className="muted">שינוי חל על מורים חדשים. מורים קיימים שומרים את ההגדרות שלהם.</p>
      <Link className="btn secondary" href="/admin">חזרה</Link>
    </main>
  );
}
