// Checks that this computer is ready to edit videos. Changes nothing, uploads nothing and costs nothing.
//   Run:  npm run worker:check
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { STATUS_TEXT, checkConnections, workerTranscribers } from "../src/lib/connections/check";
import { TRANSCRIBER_KEYS, pickTranscriber } from "../src/lib/video/transcribe";

let blocked = 0;
const line = (ok: boolean, name: string, text: string, must = true) => {
  if (!ok && must) blocked++;
  console.log(`${ok ? "[תקין]" : must ? "[חסר]" : "[שים לב]"} ${name}: ${text}`);
};

async function main() {
  const env = process.env;
  for (const cmd of ["ffmpeg", "ffprobe"]) {
    const ok = spawnSync(cmd, ["-version"]).status === 0;
    line(ok, cmd, ok ? "מותקן" : "לא מותקן. בווינדוס: winget install Gyan.FFmpeg");
  }
  const fonts = env.FONTS_DIR || "./worker/fonts";
  const hasFont = existsSync(fonts) && readdirSync(fonts).some((f) => /heebo.*\.(ttf|otf)$/i.test(f));
  line(hasFont, "גופן Heebo", hasFont ? "נמצא" : `אין קובץ גופן בתיקייה ${fonts}. הכתוביות ייצאו בגופן אחר`, false);

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) line(false, "המסד", "חסר NEXT_PUBLIC_SUPABASE_URL או SUPABASE_SECRET_KEY");
  else {
    const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const waiting = await db.from("videos").select("id", { count: "exact" }).in("status", ["uploaded", "render_queued"]).limit(1);
    // Only the secret key may ask this. With the public key the first question succeeds too, and shows no videos.
    const server = await db.auth.admin.listUsers({ page: 1, perPage: 1 }).catch(() => ({ error: true }));
    if (waiting.error || server.error) line(false, "המסד", "אין חיבור, או שהמפתח הוא לא המפתח הסודי");
    else line(true, "המסד", `מחובר. סרטונים שמחכים: ${waiting.count ?? 0}`);
  }

  const services = await checkConnections(workerTranscribers(env), env, { probe: true });
  for (const s of services) line(s.status === "ok", s.name, `${STATUS_TEXT[s.status]}${s.note ? `. ${s.note}` : ""}`, false);
  const chosen = pickTranscriber(env);
  const works = chosen && services.some((s) => s.id === chosen && (s.status === "ok" || s.status === "attention"));
  line(Boolean(works), "שירות התמלול שנבחר", chosen ?? `אין. צריך אחד מהמפתחות ${Object.values(TRANSCRIBER_KEYS).join(" / ")}${env.TRANSCRIBE_PROVIDER ? ", ושם נכון ב-TRANSCRIBE_PROVIDER" : ""}`);
  const timer = Boolean(env.APP_URL && env.CRON_SECRET);
  line(timer, "פרסום מתוזמן", timer ? "מוגדר" : "חסר APP_URL או CRON_SECRET. העריכה תעבוד, פוסטים מתוזמנים לא יישלחו", false);

  console.log(blocked ? `\nעוד לא מוכן. צריך להשלים כל שורה שמסומנת [חסר].` : "\nמוכן. מפעילים עם: npm run worker");
  process.exitCode = blocked ? 1 : 0;
}
main().catch(() => { console.error("הבדיקה עצמה נכשלה"); process.exitCode = 1; });
