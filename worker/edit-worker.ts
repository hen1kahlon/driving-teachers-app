// Editing worker. Runs on its own small server (not on Vercel): it needs ffmpeg and minutes of CPU.
//   Needs: ffmpeg + ffprobe installed, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, OPENAI_API_KEY,
//   optional OPENAI_TRANSCRIBE_MODEL (default whisper-1), FONTS_DIR (folder with the Heebo font).
//   Start:  npx tsx worker/edit-worker.ts        (loops; one job at a time)
import { createClient } from "@supabase/supabase-js";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SCHEDULED_PATHS } from "../src/lib/scheduled";
import { buildAss } from "../src/lib/video/ass";
import { renderArgs } from "../src/lib/video/ffmpeg";
import { claimNextVideo, failLostJobs, withHeartbeat } from "../src/lib/video/queue";
import { removeExpiredVideos } from "../src/lib/video/retention";
import { prepareOverlays } from "./visuals";
import { planVisuals } from "../src/lib/video/visuals";
import { keepSegments, remapWords, totalLength, type Word } from "../src/lib/video/words";

const BUCKET = "teacher-videos";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SECRET_KEY!;
if (!url || !key) throw new Error("missing Supabase settings");
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const log = (event: string, extra: Record<string, string | number> = {}) => console.log(JSON.stringify({ event, ...extra })); // no names, no content

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", () => reject(new Error(`${cmd}_failed:not_started`))); // without this, a missing ffmpeg stops the whole worker
    p.on("close", (c) => (c === 0 ? resolve(out) : reject(new Error(`${cmd}_failed:${err.slice(-200)}`))));
  });
}

async function download(path: string, to: string) {
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error("download_failed");
  await writeFile(to, Buffer.from(await data.arrayBuffer()));
}

async function transcribe(row: { id: string; teacher_id: string; file_path: string }) {
  const dir = await mkdtemp(join(tmpdir(), "vid-"));
  try {
    const raw = join(dir, "raw"), mp3 = join(dir, "a.mp3");
    await download(row.file_path, raw);
    const dur = Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", raw])).trim());
    // The length is read for free. The minutes are then claimed atomically (one lock per teacher) BEFORE anything is paid for.
    if (!Number.isFinite(dur) || dur <= 0) throw new Error("bad_duration");
    const audio = await run("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", raw]);
    if (!audio.trim()) throw new Error("no_audio");
    const claim = await db.rpc("claim_video_minutes", { p_video: row.id, p_seconds: dur });
    const c = claim.data as { ok?: boolean; error?: string } | null;
    if (claim.error || !c) throw new Error("claim_failed");
    if (!c.ok) throw new Error(c.error ?? "claim_failed");
    await run("ffmpeg", ["-y", "-i", raw, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", mp3]);
    const size = (await stat(mp3)).size;
    if (size > 24 * 1024 * 1024) throw new Error("too_long");
    const form = new FormData();
    form.set("file", new Blob([await readFile(mp3)], { type: "audio/mpeg" }), "a.mp3");
    form.set("model", process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1");
    form.set("language", "he");
    form.set("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(600_000) }).catch(() => null);
    if (!res) throw new Error("transcribe_network");
    if (!res.ok) throw new Error(`transcribe_http_${res.status}`);
    const json = (await res.json()) as { words?: { word: string; start: number; end: number }[] };
    const words: Word[] = (json.words ?? []).map((x) => ({ w: x.word.trim(), s: x.start, e: x.end })).filter((x) => x.w);
    if (!words.length) throw new Error("no_speech");
    const saved = await db.from("videos").update({ transcript: words, duration_seconds: dur, status: "transcript_ready", error_code: null }).eq("id", row.id);
    if (saved.error) throw new Error("save_failed");
    log("video.transcribed", { words: words.length });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function render(row: { id: string; teacher_id: string; file_path: string; transcript: Word[]; duration_seconds: number; style: "clean" | "colorful" | "minimal"; end_name: string | null; end_city: string | null; end_phone: string | null; visuals: boolean }) {
  const dir = await mkdtemp(join(tmpdir(), "vid-"));
  try {
    const raw = join(dir, "raw"), out = join(dir, "out.mp4"), ass = join(dir, "c.ass");
    await download(row.file_path, raw);
    const segs = keepSegments(row.transcript, row.duration_seconds);
    if (!segs.length) throw new Error("no_speech");
    const mapped = remapWords(row.transcript, segs), length = totalLength(segs);
    await writeFile(ass, buildAss(mapped, length, row.style, { name: row.end_name ?? "", city: row.end_city ?? "", phone: row.end_phone ?? "" }));
    const plan = row.visuals ? planVisuals(mapped, length) : [];
    const overlays = await prepareOverlays(plan, dir);
    await run("ffmpeg", renderArgs(raw, ass, segs, out, process.env.FONTS_DIR || "./worker/fonts", overlays, length));
    log("video.visuals", { count: overlays.length });
    const path = `${row.teacher_id}/${row.id}/edited.mp4`;
    const up = await db.storage.from(BUCKET).upload(path, await readFile(out), { contentType: "video/mp4", upsert: true });
    if (up.error) throw new Error("upload_failed");
    const saved = await db.from("videos").update({ edited_path: path, status: "ready", error_code: null }).eq("id", row.id).select("id");
    if (saved.error) throw new Error("save_failed");
    if (!saved.data.length) {
      // The teacher deleted the video while it was being edited: the new file must not stay behind.
      await db.storage.from(BUCKET).remove([path]);
      log("video.deleted_while_rendering");
      return;
    }
    log("video.rendered", { parts: segs.length });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Takes one waiting job. The status change is the claim, so two workers never take the same video. */
async function tick(): Promise<boolean> {
  const t = await claimNextVideo<Parameters<typeof transcribe>[0]>(db, "uploaded", "transcribing", "id, teacher_id, file_path");
  if (t) {
    try { await withHeartbeat(db, t.id, "transcribing", () => transcribe(t)); } catch (e) { await fail(t.id, e); }
    return true;
  }
  const r = await claimNextVideo<Parameters<typeof render>[0]>(db, "render_queued", "rendering", "*");
  if (r) {
    try { await withHeartbeat(db, r.id, "rendering", () => render(r)); } catch (e) { await fail(r.id, e); }
    return true;
  }
  return false;
}

// Failures that are ours (not the teacher's file): the minutes go back, once.
const OUR_FAULT = new Set(["claim_failed", "transcribe_network", "download_failed", "upload_failed", "save_failed", "ffmpeg_failed", "ffprobe_failed", "scene_failed", "failed"]);
const isOurs = (code: string) => OUR_FAULT.has(code) || code.startsWith("transcribe_http_"); // any refusal of the transcription service: a wrong key, no credit, too busy
async function fail(id: string, e: unknown) {
  const code = (e instanceof Error ? e.message : "failed").split(":")[0].slice(0, 40);
  if (isOurs(code)) await db.rpc("refund_video_minutes", { p_video: id });
  const { error } = await db.from("videos").update({ status: "failed", error_code: code }).eq("id", id);
  if (error) log("video.fail_not_saved"); // it is picked up as a lost job after 15 minutes
  log("video.failed", { code });
}

let lastScheduledCall = 0;
/** Once a minute: asks the web app to send due posts, send waiting mails and delete expired leads. The app does the work. */
async function callScheduled() {
  if (!process.env.APP_URL || !process.env.CRON_SECRET || Date.now() - lastScheduledCall < 60_000) return;
  lastScheduledCall = Date.now();
  // One job that fails does not stop the others, and every failure is logged (a login redirect counts as a failure).
  for (const path of SCHEDULED_PATHS) {
    try {
      const r = await fetch(`${process.env.APP_URL}${path}`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, redirect: "manual", signal: AbortSignal.timeout(310_000) });
      if (!r.ok) log("scheduled.call_failed", { path, code: r.status });
    } catch { log("scheduled.call_failed", { path, code: "network" }); }
  }
}

let lastPurge = 0;
/** Once an hour: removes uploads that were started more than 24 hours ago and never finished (rows and files). */
async function purgeStaleUploads() {
  if (Date.now() - lastPurge < 3_600_000) return;
  lastPurge = Date.now();
  const { data, error } = await db.rpc("purge_stale_uploads");
  if (error) { log("purge.failed", { code: error.code ?? "db" }); return; }
  const paths = ((data ?? []) as { file_path: string }[]).map((r) => r.file_path);
  if (paths.length) await db.storage.from(BUCKET).remove(paths).catch(() => undefined);
  log("purge.uploads", { count: paths.length });
}

let lastExpiry = 0;
/** Once an hour: videos whose keeping time is over. The database decides which, the files are removed here. */
async function expireVideos() {
  if (Date.now() - lastExpiry < 3_600_000) return;
  lastExpiry = Date.now();
  const { videos, files } = await removeExpiredVideos(db, BUCKET);
  if (videos || files) log("video.expired", { videos, files });
}

let lastLostCheck = 0;
/** Once a minute: videos that another run of the worker left in the middle. */
async function releaseLostJobs() {
  if (Date.now() - lastLostCheck < 60_000) return;
  lastLostCheck = Date.now();
  const count = await failLostJobs(db);
  if (count) log("video.lost_jobs", { count });
}

async function main() {
  for (;;) {
    await callScheduled();
    await releaseLostJobs().catch(() => log("video.lost_jobs_failed"));
    await purgeStaleUploads().catch(() => undefined);
    await expireVideos().catch((e) => log("video.expire_failed", { code: e instanceof Error ? e.message.slice(0, 40) : "unknown" }));
    let worked = false;
    try { worked = await tick(); } catch (e) { log("worker.error", { code: e instanceof Error ? e.message.slice(0, 40) : "unknown" }); }
    if (!worked) await new Promise((r) => setTimeout(r, 10000));
  }
}
if (process.argv[1]?.endsWith("edit-worker.ts")) void main();
export { callScheduled, render, tick };
