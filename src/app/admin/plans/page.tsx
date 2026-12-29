import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { TestBanner } from "@/components/TestBanner";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "../guard";
import { assignPlan, savePlan } from "../actions";

export const metadata = { title: "חבילות מנוי" };

type Plan = { id: string; name_he: string; price_monthly: number | null; edit_minutes: number; posts: number; sort: number; active: boolean };

export default async function PlansPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const supabase = await createClient();
  const [{ data: plans, error: e1 }, { data: teachers, error: e2 }, { data: subs, error: e3 }] = await Promise.all([
    supabase.from("plans").select("*").order("sort"),
    supabase.rpc("admin_list_teachers"),
    supabase.from("subscriptions").select("user_id, plan_id"),
  ]);
  if (e1 || e2 || e3) throw new Error("plans_read_failed"); // an empty list would look like no plans at all
  const planOf = new Map((subs ?? []).map((s) => [s.user_id, s.plan_id]));
  const list = (plans ?? []) as Plan[];
  return (
    <main>
      <TestBanner />
      <h1>חבילות מנוי</h1>
      {sp.saved && <p className="ok" role="status">נשמר.</p>}
      {sp.error && <p className="error" role="alert">ערך לא תקין. מזהה באנגלית קטנה (2 עד 20 תווים), מספרים שלמים, מחיר 0 עד 10,000 או ריק.</p>}
      <p className="muted">המגבלות נאכפות בשרת. שינוי חל מיד על כל מי ששייך לחבילה. מחיר ריק = עוד לא הוחלט.</p>
      {[...list, null].map((p) => (
        <form action={savePlan} className="card" key={p?.id ?? "new"}>
          <h2>{p ? p.name_he : "חבילה חדשה"}</h2>
          <label>מזהה (אנגלית){p ? <input name="id" value={p.id} readOnly /> : <input name="id" required pattern="[a-z][a-z0-9_]{1,19}" />}</label>
          <label>שם בעברית<input name="name" defaultValue={p?.name_he ?? ""} maxLength={40} required /></label>
          <label>מחיר חודשי<input name="price" inputMode="decimal" defaultValue={p?.price_monthly ?? ""} /></label>
          <label>דקות עריכה בחודש<input name="edit_minutes" inputMode="numeric" defaultValue={p?.edit_minutes ?? 0} required /></label>
          <label>פרסומים בחודש<input name="posts" inputMode="numeric" defaultValue={p?.posts ?? 0} required /></label>
          <label>סדר תצוגה<input name="sort" inputMode="numeric" defaultValue={p?.sort ?? 10} required /></label>
          <label><input type="checkbox" name="active" value="1" defaultChecked={p?.active ?? true} /> פעילה</label>
          <SubmitButton pendingText="שומר...">שמירה</SubmitButton>
        </form>
      ))}
      <h2>שיוך מורה לחבילה</h2>
      <form action={assignPlan} className="card">
        <label>מורה
          <select name="user" required>
            {((teachers ?? []) as { user_id: string; full_name: string | null; email: string }[]).map((t) => (
              <option key={t.user_id} value={t.user_id}>{t.full_name || t.email} · {planOf.get(t.user_id) ?? ""}</option>
            ))}
          </select>
        </label>
        <label>חבילה
          <select name="plan" required>{list.map((p) => <option key={p.id} value={p.id}>{p.name_he}</option>)}</select>
        </label>
        <SubmitButton pendingText="משייך...">שיוך</SubmitButton>
      </form>
      <Link className="btn secondary" href="/admin">חזרה</Link>
    </main>
  );
}
