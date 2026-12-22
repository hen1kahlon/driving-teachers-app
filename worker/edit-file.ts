// Edits one video file on this computer, with no database and no app. For trying the editing out.
//   Needs: ffmpeg + ffprobe, OPENAI_API_KEY (unless --transcript is given), the Heebo font in worker/fonts (or FONTS_DIR).
//   Run:   npx tsx worker/edit-file.ts <video> [--style clean|colorful|minimal] [--name "..."] [--city "..."] [--phone "..."] [--no-visuals] [--transcript words.json]
//   Result: <video>.edited.mp4 next to the original.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { buildAss } from "../src/lib/video/ass";
import { renderArgs } from "../src/lib/video/ffmpeg";
import { planVisuals } from "../src/lib/video/visuals";
import { keepSegments, remapWords, totalLength, type Word } from "../src/lib/video/words";
import { prepareOverlays } from "./visuals";

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", () => reject(new Error(`${cmd} לא מותקן`)));
    p.on("close", (c) => (c === 0 ? resolve(out) : reject(new Error(`${cmd} נכשל: ${err.slice(-300)}`))));
  });
}

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const input = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--") && args[i - 1] !== "--no-visuals"));

async function main() {
  if (!input) throw new Error("חסר קובץ וידאו. דוגמה: npx tsx worker/edit-file.ts video.mp4");
  const style = (flag("style") ?? "clean") as "clean" | "colorful" | "minimal";
  const dir = await mkdtemp(join(tmpdir(), "edit-"));
  try {
    const dur = Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input])).trim());
    let words: Word[];
    const tfile = flag("transcript");
    if (tfile) words = JSON.parse(await readFile(tfile, "utf8"));
    else {
      if (!process.env.OPENAI_API_KEY) throw new Error("חסר OPENAI_API_KEY");
      const mp3 = join(dir, "a.mp3");
      await run("ffmpeg", ["-y", "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", mp3]);
      const form = new FormData();
      form.set("file", new Blob([await readFile(mp3)], { type: "audio/mpeg" }), "a.mp3");
      form.set("model", process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1");
      form.set("language", "he");
      form.set("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      const res = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form });
      if (!res.ok) throw new Error(`התמלול נכשל (${res.status})`);
      const json = (await res.json()) as { words?: { word: string; start: number; end: number }[] };
      words = (json.words ?? []).map((x) => ({ w: x.word.trim(), s: x.start, e: x.end })).filter((x) => x.w);
    }
    if (!words.length) throw new Error("לא זוהה דיבור בסרטון");
    const segs = keepSegments(words, dur);
    const mapped = remapWords(words, segs), length = totalLength(segs);
    const ass = join(dir, "c.ass");
    await writeFile(ass, buildAss(mapped, length, style, { name: flag("name") ?? "", city: flag("city") ?? "", phone: flag("phone") ?? "" }));
    const overlays = args.includes("--no-visuals") ? [] : await prepareOverlays(planVisuals(mapped, length), dir);
    const p = parse(input);
    const out = join(p.dir, `${p.name}.edited.mp4`);
    await run("ffmpeg", renderArgs(input, ass, segs, out, process.env.FONTS_DIR || "./worker/fonts", overlays, length));
    console.log(`מוכן: ${out} (${overlays.length} המחשות)`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error("שגיאה:", e instanceof Error ? e.message : e); process.exit(1); });
