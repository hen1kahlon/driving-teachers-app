import { afterEach, describe, expect, it, vi } from "vitest";
import { pickTranscriber, transcribeAudio, wordErrorRate, wordsFromTokens } from "@/lib/video/transcribe";

const mp3 = new Uint8Array([1, 2, 3]);
type Call = { method: string; url: string; body: unknown };
function fakeFetch(answer: (method: string, url: string) => Response | null) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, body: init.body });
    const r = answer(method, url);
    if (!r) throw new TypeError("fetch failed");
    return r;
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());
const tok = (text: string, start_ms: number, end_ms: number) => ({ text, start_ms, end_ms });

describe("choosing the service", () => {
  it("takes the one that was named, and never another one when that name is wrong or has no key", () => {
    const env = { SONIOX_API_KEY: "a", ELEVENLABS_API_KEY: "b" };
    expect(pickTranscriber(env)).toBe("soniox");
    expect(pickTranscriber({ ...env, TRANSCRIBE_PROVIDER: "elevenlabs" })).toBe("elevenlabs");
    expect(pickTranscriber({ ...env, TRANSCRIBE_PROVIDER: "openai" })).toBeNull();
    expect(pickTranscriber({ ...env, TRANSCRIBE_PROVIDER: "elevnlabs" })).toBeNull();
    expect(pickTranscriber({})).toBeNull();
  });
});

describe("pieces of words", () => {
  const want = [{ w: "שלום", s: 0.1, e: 0.4 }, { w: "לכולם.", s: 0.5, e: 0.9 }];
  it("joins them by the spaces of the full text", () => {
    expect(wordsFromTokens([tok("של", 100, 200), tok("ום", 200, 400), tok("לכו", 500, 700), tok("לם", 700, 850), tok(".", 850, 900)], "שלום לכולם.")).toEqual(want);
  });
  it("joins them when the space is inside the pieces", () => {
    expect(wordsFromTokens([tok("של", 100, 200), tok("ום", 200, 400), tok(" לכו", 500, 700), tok("לם.", 700, 900)], "שלום לכולם.")).toEqual(want);
  });
  it("works when the space is a piece of its own", () => {
    expect(wordsFromTokens([tok("שלום", 100, 400), tok(" ", 400, 500), tok("לכולם.", 500, 900)], "שלום לכולם.")).toEqual(want);
  });
});

describe("Soniox", () => {
  const env = { SONIOX_API_KEY: "k" };
  const service = (status: string) => (method: string, url: string) => {
    if (method === "DELETE") return new Response(null, { status: 204 });
    if (url.endsWith("/files")) return Response.json({ id: "f1" }, { status: 201 });
    if (method === "POST") return Response.json({ id: "j1", status: "queued" }, { status: 201 });
    if (url.endsWith("/transcript")) return Response.json({ text: "שלום לכולם", tokens: [tok("שלום", 100, 400), tok(" לכולם", 500, 900)] });
    return Response.json({ id: "j1", status });
  };
  it("asks in Europe, for Hebrew, and deletes the audio and the text at the end", async () => {
    const calls = fakeFetch(service("completed"));
    expect(await transcribeAudio("soniox", mp3, env, 0)).toEqual([{ w: "שלום", s: 0.1, e: 0.4 }, { w: "לכולם", s: 0.5, e: 0.9 }]);
    expect(calls.every((c) => c.url.startsWith("https://api.eu.soniox.com/v1/"))).toBe(true);
    expect(JSON.parse(String(calls[1].body))).toEqual({ model: "stt-async-v6", file_id: "f1", language_hints: ["he"] });
    expect(calls.filter((c) => c.method === "DELETE").map((c) => c.url.split("/v1/")[1])).toEqual(["transcriptions/j1", "files/f1"]);
  });
  it("deletes also when the work failed, and says only a code", async () => {
    const calls = fakeFetch(service("error"));
    await expect(transcribeAudio("soniox", mp3, env, 0)).rejects.toThrow(/^transcribe_failed$/);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(2);
  });
});

describe("ElevenLabs and OpenAI", () => {
  it("keeps words only, without spaces and sounds", async () => {
    const calls = fakeFetch(() => Response.json({ words: [{ text: "שלום", type: "word", start: 0.1, end: 0.4 }, { text: " ", type: "spacing", start: 0.4, end: 0.5 }, { text: "(צחוק)", type: "audio_event", start: 0.5, end: 0.6 }] }));
    expect(await transcribeAudio("elevenlabs", mp3, { ELEVENLABS_API_KEY: "k" })).toEqual([{ w: "שלום", s: 0.1, e: 0.4 }]);
    const form = calls[0].body as FormData;
    expect([form.get("model_id"), form.get("language_code"), form.get("timestamps_granularity")]).toEqual(["scribe_v3", "he", "word"]);
  });
  it("still reads the old service", async () => {
    fakeFetch(() => Response.json({ words: [{ word: " שלום", start: 0.1, end: 0.4 }] }));
    expect(await transcribeAudio("openai", mp3, { OPENAI_API_KEY: "k" })).toEqual([{ w: "שלום", s: 0.1, e: 0.4 }]);
  });
  it("turns every fault into a short code", async () => {
    const env = { ELEVENLABS_API_KEY: "k" };
    fakeFetch(() => Response.json({ detail: "secret text" }, { status: 401 }));
    await expect(transcribeAudio("elevenlabs", mp3, env)).rejects.toThrow(/^transcribe_http_401$/);
    fakeFetch(() => new Response("<html>", { status: 200 }));
    await expect(transcribeAudio("elevenlabs", mp3, env)).rejects.toThrow(/^transcribe_bad_answer$/);
    fakeFetch(() => null);
    await expect(transcribeAudio("elevenlabs", mp3, env)).rejects.toThrow(/^transcribe_network$/);
    await expect(transcribeAudio("soniox", mp3, env)).rejects.toThrow(/^transcribe_no_key$/);
  });
});

it("counts mistakes without counting punctuation", () => {
  expect(wordErrorRate("עצרנו לפני מעבר החציה.", "עצרנו, לפני מעבר החציה")).toBe(0);
  expect(wordErrorRate("עצרנו לפני מעבר החציה", "עצרנו לפני המעבר")).toBe(0.5);
  expect(wordErrorRate("", "")).toBe(0);
});
