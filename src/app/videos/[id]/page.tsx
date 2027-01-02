import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { TestBanner } from "@/components/TestBanner";
import { signedInTeacher } from "@/lib/expenses/view";
import { createClient } from "@/lib/supabase/server";
import { PLATFORM_HE, POST_STATUS_HE, postErrorText, type Platform } from "@/lib/social/platforms";
import { goesSoon, keepLines } from "@/lib/video/retention";
import { canRetry, isFileProblem, STATUS_HE, supportCode, waitsLong, workErrorText } from "@/lib/video/rules";
import { videoTitle } from "@/lib/video/title";
import type { Word } from "@/lib/video/words";
import { Retry } from "../Retry";
import { Approve } from "./Approve";
import { CancelPost, Publish, ResolvePost } from "./Publish";
import { Title } from "./Title";
import { VideoEditor } from "./VideoEditor";

export const metadata = { title: "סרטון" };

const QUEUED = ["uploaded", "render_queued"];
const WORKING = ["transcribing", "rendering"];

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await signedInTeacher())) redirect("/login");
  const { id } = await params;
  const supabase = await createClient();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ data: v, error: e1 }, { data: prof, error: e2 }, { data: allAccounts, error: e3 }, { data: posts, error: e4 }] = await Promise.all([
    supabase.from("videos").select("id, title, status, created_at, updated_at, duration_seconds, style, visuals, transcript, end_name, end_city, end_phone, error_code, edited_path, raw_expires_at, raw_deleted_at, edited_expires_at").eq("id", id).maybeSingle(),
    supabase.from("teacher_profiles").select("full_name, phone").maybeSingle(),
    supabase.from("social_accounts").select("id, platform, display_name, status"),
    supabase.from("video_posts").select("id, account_id, scheduled_at, status, error_code").eq("video_id", id).order("scheduled_at"),
  ]);
  if (e1 || e2 || e3 || e4) throw new Error("video_read_failed");
  if (!v) notFound();
  const accounts = (allAccounts ?? []).filter((a) => a.status === "active"); // old posts may belong to an account that is not connected now
  const status = v.status as keyof typeof STATUS_HE;
  const words = (v.transcript as Word[] | null) ?? [];
  const title = videoTitle(v.title, v.created_at);
  const hasEdited = Boolean(v.edited_path) && ["ready", "approved", "failed"].includes(v.status);
  const canEdit = ["transcript_ready", "ready", "failed"].includes(v.status) && !v.raw_deleted_at && !(v.status === "failed" && isFileProblem(v.error_code));
  const code = supportCode(v.error_code);

  return (
    <main>
      <TestBanner />
      <Title id={v.id} title={title} suggestion={title === v.title ? "" : words.slice(0, 6).map((x) => x.w).join(" ").replace(/[.,?!]+$/, "")} />
      <p><strong>{STATUS_HE[status]}</strong></p>
      {(QUEUED.includes(v.status) || WORKING.includes(v.status)) && <AutoRefresh />}
      {QUEUED.includes(v.status) && (waitsLong(v.updated_at)
        ? <p className="warn">הסרטון שמור, אבל העריכה עוד לא התחילה לעבוד עליו, וזה לוקח יותר מהרגיל. לא צריך להעלות אותו שוב: הוא יטופל ברגע שהעריכה תחזור לפעול.</p>
        : <p className="notice">הסרטון שמור ומחכה בתור. העבודה עליו עוד לא התחילה, ואפשר לצאת מהדף ולחזור אחר כך.</p>)}
      {WORKING.includes(v.status) && <p className="notice">העבודה מתבצעת ברקע. אפשר לצאת מהדף ולחזור אחר כך.</p>}
      {keepLines(v, posts ?? []).map((line) => <p key={line} className={goesSoon(v, posts ?? []) ? "warn" : "muted"}>{line}</p>)}
      {v.status === "failed" && (
        <div className="card">
          <p className="warn"><strong>למה זה נכשל: </strong>{workErrorText(v.error_code)}</p>
          {code && <p className="muted">קוד לתמיכה: <bdi dir="ltr">{code}</bdi></p>}
          {canRetry(v) ? <Retry id={v.id} title={title} /> : <Link className="btn secondary" href="/videos">להעלאת סרטון אחר</Link>}
        </div>
      )}
      <VideoEditor
        key={v.status}
        id={v.id} status={v.status} visuals={v.visuals} words={words} duration={Number(v.duration_seconds) || 0} style={v.style}
        name={v.end_name ?? prof?.full_name ?? ""} city={v.end_city ?? ""} phone={v.end_phone ?? prof?.phone ?? ""}
        hasEdited={hasEdited} hasRaw={canEdit || (v.status === "failed" && !v.raw_deleted_at)} canEdit={canEdit}
      >
      {hasEdited && (
        <div className="card">
          {v.status === "failed" && <p className="muted">זו העריכה הקודמת.</p>}
          <div><a className="btn secondary" href={`/videos/${v.id}/file?download=1`}>הורדה</a></div>
          {v.status === "ready" && <Approve id={v.id} />}
          {v.status === "ready" && canEdit && <p className="muted">האישור הוא לסרטון הערוך שבנגן. תיקון בטקסט נכנס אליו רק אחרי "עריכה מחדש".</p>}
          {v.status === "approved" && <p className="ok">אושר. אפשר לתזמן פרסום.</p>}
        </div>
      )}
      </VideoEditor>
      {v.status === "approved" && <Publish hasUnknown={(posts ?? []).some((p) => p.status === "unknown")} videoId={v.id} accounts={accounts as { id: string; platform: Platform; display_name: string }[]} />}
      {(posts ?? []).map((p) => (
        <div className="card" key={p.id}>
          <div className="row">
            <span>{PLATFORM_HE[(allAccounts ?? []).find((a) => a.id === p.account_id)?.platform as Platform] ?? "רשת שהוסרה"}</span>
            <strong>{POST_STATUS_HE[p.status as keyof typeof POST_STATUS_HE]}</strong>
          </div>
          <div className="muted">{new Date(p.scheduled_at).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" })}{p.error_code ? ` · ${postErrorText(p.error_code)}` : ""}</div>
          {p.status === "queued" && <CancelPost id={p.id} />}
          {p.status === "unknown" && <ResolvePost id={p.id} />}
        </div>
      ))}
      <Link className="btn secondary" href="/videos">חזרה לסרטונים</Link>
    </main>
  );
}
