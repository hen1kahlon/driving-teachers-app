import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { TestBanner } from "@/components/TestBanner";
import { israelDate } from "@/lib/expenses/checks";
import { fmtDay, signedInTeacher } from "@/lib/expenses/view";
import { createClient } from "@/lib/supabase/server";
import { EDITED_DAYS, goesAt, goesSoon, lastDay, ORIGINAL_DAYS } from "@/lib/video/retention";
import { canRetry, STATUS_HE, STYLES, workErrorText } from "@/lib/video/rules";
import { videoTitle } from "@/lib/video/title";
import { ConfirmPost } from "@/components/ConfirmPost";
import { Retry } from "./Retry";
import { UploadVideo } from "./UploadVideo";

export const metadata = { title: "סרטונים" };

export default async function VideosPage() {
  if (!(await signedInTeacher())) redirect("/login");
  const supabase = await createClient();
  const { data, error } = await supabase.from("videos").select("id, title, style, status, error_code, size_bytes, created_at, edited_path, raw_expires_at, raw_deleted_at, edited_expires_at, video_posts(status)").order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error("videos_read_failed"); // not "no videos yet"
  return (
    <main>
      <TestBanner />
      <h1>סרטונים</h1>
      <p>מעלים סרטון גולמי, והמערכת תערוך אותו עם כתוביות ותציג לך לאישור לפני כל פרסום.</p>
      {data.some((v) => ["uploaded", "transcribing", "render_queued", "rendering"].includes(v.status)) && <AutoRefresh />}
      <UploadVideo />
      <p className="notice">אחרי ההעלאה המערכת מתמללת, ואז אפשר לתקן את הטקסט ולבחור סגנון. אחרי שהסרטון הערוך מאושר אפשר לתזמן לו פרסום ברשתות.</p>
      <p className="muted">הקובץ המקורי נשמר {ORIGINAL_DAYS} יום והסרטון הערוך {EDITED_DAYS} יום, מהפעולה האחרונה שלך בסרטון. אחר כך הם נמחקים. שבוע לפני שסרטון נמחק לגמרי תופיע תזכורת בדף הבית.</p>
      {(data ?? []).map((v) => { const day = fmtDay(israelDate(new Date(v.created_at))), title = videoTitle(v.title, v.created_at); return (
        <div className="card" key={v.id}>
          <div className="row"><Link href={`/videos/${v.id}`}><strong>{title}</strong></Link><span>{STATUS_HE[v.status as keyof typeof STATUS_HE]}</span></div>
          <div className="muted">{day} · {(v.size_bytes / 1048576).toFixed(0)} MB · סגנון {STYLES[v.style as keyof typeof STYLES]}</div>
          {goesSoon(v, v.video_posts) && <p className="warn">הסרטון יימחק אחרי {lastDay(goesAt(v, v.video_posts)!)}.</p>}
          {v.status === "failed" && <p className="warn">{workErrorText(v.error_code)}</p>}
          {canRetry(v) && <Retry id={v.id} title={title} />}
          <ConfirmPost label="מחיקה" warning="למחוק את הסרטון? אי אפשר לשחזר." action="כן, למחוק" path="/videos/delete" id={v.id} failed="המחיקה נכשלה והסרטון עוד כאן. אפשר לנסות שוב." />
        </div>
      ); })}
      {!data?.length && <p className="muted">עוד לא הועלו סרטונים.</p>}
      <Link className="btn secondary" href="/marketing">חזרה</Link>
    </main>
  );
}
