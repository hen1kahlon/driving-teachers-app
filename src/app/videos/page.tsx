import Link from "next/link";
import { redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { fmtDay, signedInTeacher } from "@/lib/expenses/view";
import { createClient } from "@/lib/supabase/server";
import { STATUS_HE, STYLES } from "@/lib/video/rules";
import { DeleteVideo } from "./DeleteVideo";
import { UploadVideo } from "./UploadVideo";

export default async function VideosPage() {
  if (!(await signedInTeacher())) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.from("videos").select("id, title, style, status, size_bytes, created_at").order("created_at", { ascending: false }).limit(100);
  return (
    <main>
      <TestBanner />
      <h1>סרטונים</h1>
      <p>מעלים סרטון גולמי, והמערכת תערוך אותו עם כתוביות ותציג לך לאישור לפני כל פרסום.</p>
      <UploadVideo />
      <p className="notice">אחרי ההעלאה המערכת מתמללת, ואתה מתקן מילים ובוחר סגנון. פרסום ברשתות נבנה בשלב הבא.</p>
      {(data ?? []).map((v) => (
        <div className="card" key={v.id}>
          <div className="row"><Link href={`/videos/${v.id}`}><strong>{v.title || "בלי שם"}</strong></Link><span>{STATUS_HE[v.status as keyof typeof STATUS_HE]}</span></div>
          <div className="muted">{fmtDay(v.created_at.slice(0, 10))} · {(v.size_bytes / 1048576).toFixed(0)} MB · סגנון {STYLES[v.style as keyof typeof STYLES]}</div>
          <DeleteVideo id={v.id} />
        </div>
      ))}
      {!data?.length && <p className="muted">עוד לא הועלו סרטונים.</p>}
      <Link className="btn secondary" href="/home">חזרה</Link>
    </main>
  );
}
