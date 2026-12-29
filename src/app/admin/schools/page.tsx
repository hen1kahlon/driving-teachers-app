import Link from "next/link";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { SubmitButton } from "@/components/SubmitButton";
import { TestBanner } from "@/components/TestBanner";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "../guard";
import { mergeSchools, verifySchool } from "../actions";

export const metadata = { title: "בתי ספר לנהיגה" };

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.from("schools").select("id, name, city, status, source").is("merged_into_id", null).order("status").order("name");
  if (error) throw new Error("schools_read_failed");
  const schools = data;
  return (
    <main>
      <TestBanner />
      <h1>בתי ספר לנהיגה</h1>
      {sp.saved && <p className="ok" role="status">נשמר.</p>}
      {sp.error && <p className="error" role="alert">הפעולה לא הצליחה.</p>}
      <p className="muted">בית ספר "ממתין" נוסף ידנית על ידי מורה. אפשר לאשר אותו, או למזג אותו לבית ספר קיים אם זו כפילות. המיזוג מעביר את המורים אליו.</p>
      {schools.map((s) => (
        <div className="card" key={s.id}>
          <div className="row">
            <strong>{s.name}{s.city ? `, ${s.city}` : ""}</strong>
            <span className="muted">{s.status === "verified" ? "מאומת" : "ממתין"}</span>
          </div>
          {s.status === "pending" && (
            <>
              <form action={verifySchool}>
                <input type="hidden" name="id" value={s.id} />
                <SubmitButton pendingText="מאשר...">אישור</SubmitButton>
              </form>
              <ConfirmDelete label="מיזוג לבית ספר אחר" warning="כל המורים של בית הספר הזה יעברו לבית הספר שייבחר. אי אפשר לבטל מיזוג."><form action={mergeSchools}>
                <input type="hidden" name="from" value={s.id} />
                <label>
                  מיזוג אל
                  <select name="into" defaultValue="" required>
                    <option value="" disabled>בחירת בית ספר</option>
                    {schools.filter((o) => o.id !== s.id).map((o) => (
                      <option key={o.id} value={o.id}>{o.name}{o.city ? `, ${o.city}` : ""}</option>
                    ))}
                  </select>
                </label>
                <SubmitButton className="btn danger-solid" pendingText="ממזג...">כן, למזג</SubmitButton>
              </form></ConfirmDelete>
            </>
          )}
        </div>
      ))}
      <Link className="btn secondary" href="/admin">חזרה</Link>
    </main>
  );
}
