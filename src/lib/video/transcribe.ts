/**
 * Hebrew transcription with a time for every word. Runs on the editing worker only.
 * The services sit behind one function, so they can be compared and replaced without touching the editing.
 * Errors are short codes only (`transcribe_...`): never an answer's text, which may hold what the teacher said.
 */
import type { Word } from "./words";

export const TRANSCRIBERS = ["soniox", "elevenlabs", "openai"] as const;
export type Transcriber = (typeof TRANSCRIBERS)[number];
type Env = Record<string, string | undefined>;

export const TRANSCRIBER_KEYS: Record<Transcriber, string> = {
  soniox: "SONIOX_API_KEY",
  elevenlabs: "ELEVENLABS_API_KEY",
  openai: "OPENAI_API_KEY", // whisper-1 closes on 2027-02-26
};
export const SONIOX_MODEL = "stt-async-v6";
export const ELEVENLABS_MODEL = "scribe_v3";
export const openAiModel = (env: Env) => env.OPENAI_TRANSCRIBE_MODEL || "whisper-1";

/** Europe unless "us" is written on purpose. A Soniox key works only in the region of its project. */
export const sonioxBase = (env: Env) => (env.SONIOX_REGION === "us" ? "https://api.soniox.com" : "https://api.eu.soniox.com");

/** TRANSCRIBE_PROVIDER decides. When it is empty: the first service that has a key. */
export function pickTranscriber(env: Env): Transcriber | null {
  const chosen = env.TRANSCRIBE_PROVIDER?.trim();
  if (chosen) {
    const t = TRANSCRIBERS.find((x) => x === chosen);
    return t && env[TRANSCRIBER_KEYS[t]] ? t : null; // a typing mistake must not send the audio to another service
  }
  return TRANSCRIBERS.find((t) => env[TRANSCRIBER_KEYS[t]]) ?? null;
}

async function call(url: string, init: RequestInit, timeoutMs = 60_000): Promise<Response> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
  if (!res) throw new Error("transcribe_network");
  if (!res.ok) throw new Error(`transcribe_http_${res.status}`);
  return res;
}
async function json<T>(res: Response): Promise<T> {
  try { return (await res.json()) as T; } catch { throw new Error("transcribe_bad_answer"); }
}

const audioFile = (mp3: Uint8Array) => new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" });

type Token = { text: string; start_ms: number; end_ms: number };
/**
 * Soniox answers in pieces that can be smaller than a word. The full text shows where words end,
 * so the pieces are laid along it: a space in the text, or in a piece, closes the word.
 */
export function wordsFromTokens(tokens: Token[], text: string): Word[] {
  const words: Word[] = [];
  let cur: Word | null = null, at = 0;
  const close = () => { if (cur) words.push(cur); cur = null; };
  for (const t of tokens) {
    for (const ch of t.text) {
      if (/\s/.test(ch)) { close(); continue; }
      let next = at;
      while (next < text.length && /\s/.test(text[next])) next++;
      if (text.startsWith(ch, next)) {
        if (next > at) close();
        at = next + ch.length;
      }
      if (cur) { cur.w += ch; cur.e = t.end_ms / 1000; }
      else cur = { w: ch, s: t.start_ms / 1000, e: t.end_ms / 1000 };
    }
  }
  close();
  return words;
}

async function soniox(mp3: Uint8Array, env: Env, pollMs: number): Promise<Word[]> {
  const base = `${sonioxBase(env)}/v1`, headers = { authorization: `Bearer ${env.SONIOX_API_KEY}` };
  const form = new FormData();
  form.set("file", audioFile(mp3), "a.mp3"); // a fixed name: the teacher's file name is not sent
  const file = await json<{ id: string }>(await call(`${base}/files`, { method: "POST", headers, body: form }, 300_000));
  let job: string | null = null;
  try {
    job = (await json<{ id: string }>(await call(`${base}/transcriptions`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ model: SONIOX_MODEL, file_id: file.id, language_hints: ["he"] }),
    }))).id;
    for (const until = Date.now() + 600_000; ; ) {
      const { status } = await json<{ status: string }>(await call(`${base}/transcriptions/${job}`, { headers }));
      if (status === "completed") break;
      if (status === "error") throw new Error("transcribe_failed");
      if (Date.now() > until) throw new Error("transcribe_timeout");
      await new Promise((r) => setTimeout(r, pollMs));
    }
    const out = await json<{ text?: string; tokens?: Token[] }>(await call(`${base}/transcriptions/${job}/transcript`, { headers }));
    return wordsFromTokens(out.tokens ?? [], out.text ?? "");
  } finally {
    // Nothing of the teacher stays there. If this fails, the service deletes by itself after 30 days.
    for (const path of [job && `transcriptions/${job}`, `files/${file.id}`]) {
      if (path) await call(`${base}/${path}`, { method: "DELETE", headers }).catch(() => undefined);
    }
  }
}

async function elevenlabs(mp3: Uint8Array, env: Env): Promise<Word[]> {
  const form = new FormData();
  form.set("file", audioFile(mp3), "a.mp3");
  form.set("model_id", ELEVENLABS_MODEL);
  form.set("language_code", "he");
  form.set("timestamps_granularity", "word");
  form.set("tag_audio_events", "false");
  const res = await call("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": env.ELEVENLABS_API_KEY! }, body: form }, 600_000);
  const out = await json<{ words?: { text: string; type: string; start: number; end: number }[] }>(res);
  return (out.words ?? []).filter((x) => x.type === "word").map((x) => ({ w: x.text, s: x.start, e: x.end }));
}

async function openai(mp3: Uint8Array, env: Env): Promise<Word[]> {
  const form = new FormData();
  form.set("file", audioFile(mp3), "a.mp3");
  form.set("model", openAiModel(env));
  form.set("language", "he");
  form.set("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  const res = await call("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${env.OPENAI_API_KEY}` }, body: form }, 600_000);
  const out = await json<{ words?: { word: string; start: number; end: number }[] }>(res);
  return (out.words ?? []).map((x) => ({ w: x.word, s: x.start, e: x.end }));
}

/** An empty list means that no speech was heard. */
export async function transcribeAudio(who: Transcriber, mp3: Uint8Array, env: Env = process.env, pollMs = 2000): Promise<Word[]> {
  if (!env[TRANSCRIBER_KEYS[who]]) throw new Error("transcribe_no_key");
  const words = who === "soniox" ? await soniox(mp3, env, pollMs) : who === "elevenlabs" ? await elevenlabs(mp3, env) : await openai(mp3, env);
  return words.map((x) => ({ ...x, w: x.w.trim() })).filter((x) => x.w && Number.isFinite(x.s) && Number.isFinite(x.e));
}

const plain = (s: string) => s.replace(/[\u0591-\u05c7]/g, "").replace(/[^\p{L}\p{N}\s]/gu, "").toLowerCase().split(/\s+/).filter(Boolean);
/** Share of wrong, missing and added words against a correct text (0 = perfect). Punctuation is ignored. */
export function wordErrorRate(correct: string, heard: string): number {
  const a = plain(correct), b = plain(heard);
  if (!a.length) return b.length ? 1 : 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  a.forEach((w, i) => {
    const next = [i + 1];
    b.forEach((v, j) => next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (w === v ? 0 : 1))));
    row = next;
  });
  return row[b.length] / a.length;
}
