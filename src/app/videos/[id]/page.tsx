import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { signedInTeacher } from "@/lib/expenses/view";
import { createClient } from "@/lib/supabase/server";
import { STATUS_HE } from "@/lib/video/rules";
import { Approve } from "./Approve";
import { VideoEditor } from "./VideoEditor";

const WAITING = ["uploaded", "transcribing", "render_queued", "rendering"];

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await signedInTeacher())) redirect("/login");
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: v }, { data: prof }] = await Promise.all([
    supabase.from("videos").select("id, title, status, style, visuals, transcript, end_name, end_city, end_phone, error_code, edited_path").eq("id", id).maybeSingle(),
    supabase.from("teacher_profiles").select("full_name, phone").maybeSingle(),
  ]);
  if (!v) notFound();
  const status = v.status as keyof typeof STATUS_HE;
  const words = ((v.transcript as { w: string }[] | null) ?? []).map((x) => x.w);

  return (
    <main>
      <TestBanner />
      <h1>{v.title || "סרטון"}</h1>
      <p><strong>{STATUS_HE[status]}</strong></p>
      {WAITING.includes(v.status) && <p className="notice">העבודה מתבצעת ברקע. אפשר לצאת מהדף ולחזור אחר כך.</p>}
      {v.status === "failed" && <p className="warn">העריכה נכשלה{v.error_code ? ` (${v.error_code})` : ""}. אפשר לנסות שוב.</p>}
      {["transcript_ready", "ready", "failed", "approved"].includes(v.status) && v.status !== "approved" && (
        <VideoEditor
          id={v.id} status={v.status} visuals={v.visuals} words={words} style={v.style}
          name={v.end_name ?? prof?.full_name ?? ""} city={v.end_city ?? ""} phone={v.end_phone ?? prof?.phone ?? ""}
        />
      )}
      {v.edited_path && ["ready", "approved"].includes(v.status) && (
        <div className="card">
          <video src={`/videos/${v.id}/file`} controls playsInline style={{ width: "100%", maxWidth: 360 }} />
          <div><a className="btn secondary" href={`/videos/${v.id}/file?download=1`}>הורדה</a></div>
          {v.status === "ready" && <Approve id={v.id} />}
          {v.status === "approved" && <p className="ok">אושר. פרסום ברשתות יתווסף בשלב הבא.</p>}
        </div>
      )}
      <Link className="btn secondary" href="/videos">חזרה לסרטונים</Link>
    </main>
  );
}
