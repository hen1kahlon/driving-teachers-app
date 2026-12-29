// Records the sentences of narration.ts with ElevenLabs, one WAV for each, into private/narration. npm run lessons:voice
// A sentence that was already recorded is not recorded again: the name of the file comes from the voice and the text.
// The key needs the permission "Text to Speech".
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NARRATION } from "../src/lib/video/narration";

/** "Brian", the voice that Hen chose. */
const VOICE = "nPczCjzI2devNBz1zQrb";
export const VOICE_DIR = process.env.VOICE_DIR || "./private/narration";
export const voiceFile = (text: string) => join(VOICE_DIR, `${createHash("sha256").update(`${VOICE} ${text}`).digest("hex").slice(0, 16)}.wav`);

export type Sound = { rate: number; samples: Int16Array };
/** Reads 16 bit mono WAV, without the silence at both ends. */
export function readWav(b: Buffer): Sound {
  let at = 12, rate = 0;
  while (at + 8 <= b.length) {
    const name = b.toString("latin1", at, at + 4), size = b.readUInt32LE(at + 4);
    if (name === "fmt ") {
      if (b.readUInt16LE(at + 10) !== 1 || b.readUInt16LE(at + 22) !== 16) throw new Error("voice_format");
      rate = b.readUInt32LE(at + 12);
    }
    if (name === "data") {
      const n = Math.min(size, b.length - at - 8) >> 1, all = new Int16Array(n);
      for (let i = 0; i < n; i++) all[i] = b.readInt16LE(at + 8 + i * 2);
      const loud = (v: number) => Math.abs(v) > 200, first = all.findIndex(loud), last = all.findLastIndex(loud), edge = Math.round(rate * 0.04);
      if (!rate || first < 0) throw new Error("voice_empty");
      return { rate, samples: all.slice(Math.max(0, first - edge), last + edge) };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error("voice_format");
}

/** Puts every sentence at its second, in one WAV. */
export function joinWav(sounds: Sound[], starts: number[], total: number): Buffer {
  const rate = sounds[0].rate, data = Buffer.alloc(Math.ceil(total * rate) * 2);
  sounds.forEach((s, i) => {
    if (s.rate !== rate) throw new Error("voice_format");
    const from = Math.round((starts[i] + 0.15) * rate);
    s.samples.forEach((v, k) => { if ((from + k) * 2 + 1 < data.length) data.writeInt16LE(v, (from + k) * 2); });
  });
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

export const readVoice = async (text: string) => readWav(await readFile(voiceFile(text)));

/** One sentence. Only our own words are sent, never anything of a teacher or a student. */
async function record(text: string, key: string) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, { method: "POST", headers: { "xi-api-key": key, "content-type": "application/json" }, body: JSON.stringify({ text, model_id: "eleven_v3", language_code: "he" }), signal: AbortSignal.timeout(60_000) });
    if (r.ok) {
      const wav = voiceFile(text), mp3 = `${wav}.mp3`;
      await writeFile(mp3, Buffer.from(await r.arrayBuffer()));
      const done = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", wav]).status === 0;
      await rm(mp3, { force: true });
      if (!done) throw new Error("ffmpeg");
      return;
    }
    if ((r.status !== 429 && r.status < 500) || attempt >= 4) throw new Error(`voice_${r.status}`);
    await new Promise((res) => setTimeout(res, 2000 * 2 ** attempt));
  }
}

async function main() {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("no ELEVENLABS_API_KEY in .env.worker");
  await mkdir(VOICE_DIR, { recursive: true });
  const missing = [...new Set(Object.values(NARRATION).flat())].filter((text) => !existsSync(voiceFile(text)));
  const count = missing.length, letters = missing.join("").length;
  await Promise.all([1, 2, 3].map(async () => { for (let text = missing.shift(); text; text = missing.shift()) await record(text, key); }));
  console.log(`${count} sentences, ${letters} letters`);
}
if (process.argv[1]?.replaceAll("\\", "/").endsWith("worker/voice.ts")) main().catch((e) => { console.error(e instanceof Error ? e.message : "failed"); process.exit(1); });
