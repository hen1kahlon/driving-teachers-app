// Sends one INVENTED video to every transcription service that has a key, and shows the results side by side.
//   Needs: ffmpeg, and keys in .env.worker (SONIOX_API_KEY, ELEVENLABS_API_KEY, OPENAI_API_KEY: whichever exist).
//   Run:   npm run transcribe:compare -- video.mp4 [--correct text.txt]
//   With --correct (what was really said) it also counts mistakes. Saves <video>.<service>.words.json for worker/edit-file.ts --transcript.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TRANSCRIBERS, TRANSCRIBER_KEYS, transcribeAudio, wordErrorRate } from "../src/lib/video/transcribe";

const args = process.argv.slice(2);
const at = args.indexOf("--correct");
const correctFile = at >= 0 ? args[at + 1] : undefined;
const input = args.find((a, i) => !a.startsWith("--") && (at < 0 || i !== at + 1));

async function main() {
  if (!input) throw new Error("חסר קובץ וידאו. דוגמה: npm run transcribe:compare -- video.mp4");
  const ready = TRANSCRIBERS.filter((t) => process.env[TRANSCRIBER_KEYS[t]]);
  if (!ready.length) throw new Error("אין אף מפתח תמלול בקובץ .env.worker");
  const correct = correctFile ? await readFile(correctFile, "utf8") : null;
  const dir = await mkdtemp(join(tmpdir(), "cmp-"));
  try {
    const mp3 = join(dir, "a.mp3");
    await new Promise<void>((resolve, reject) => {
      const p = spawn("ffmpeg", ["-v", "error", "-y", "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", mp3]);
      p.on("error", () => reject(new Error("ffmpeg לא מותקן")));
      p.on("close", (c) => (c === 0 ? resolve() : reject(new Error("לא הצלחתי לקרוא את הקול מהסרטון"))));
    });
    const audio = await readFile(mp3);
    for (const t of ready) {
      const start = Date.now();
      try {
        const words = await transcribeAudio(t, audio);
        const text = words.map((w) => w.w).join(" ");
        const out = `${input}.${t}.words.json`;
        await writeFile(out, JSON.stringify(words));
        const mistakes = correct === null ? "" : `, טעויות: ${(wordErrorRate(correct, text) * 100).toFixed(1)}%`;
        console.log(`\n== ${t}: ${words.length} מילים, ${((Date.now() - start) / 1000).toFixed(1)} שניות${mistakes}\n${text}\nנשמר: ${out}`);
      } catch (e) {
        console.log(`\n== ${t}: נכשל (${e instanceof Error ? e.message : "failed"})`);
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error("שגיאה:", e instanceof Error ? e.message : e); process.exit(1); });
