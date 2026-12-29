// Makes, for every goal of the student card, one picture with its stages, and one video of all of them.
// npm run lessons -- <folder> [stage]      for example: npm run lessons -- private/lessons ב
// npm run lessons -- <folder> moto         the same for the motorcycle
// npm run lessons:site                     the small films of the lessons screen, with the explanation spoken. Run it again after a change in an
//                                          animation. After a change in the words: first npm run lessons:voice
import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";
import { CARDS, FILMS, placeOf, vehicleOf, type Lesson } from "../src/lib/video/lessons";
import { NARRATION, pace } from "../src/lib/video/narration";
import { drawScene, SCENE_SIZE, SCENE_STAGES } from "../src/lib/video/scenes";
import type { SceneSigns } from "../src/lib/video/scene-kit";
import { SCENE_SECONDS, type SceneId } from "../src/lib/video/visuals";
import { sceneSigns } from "./visuals";
import { joinWav, readVoice } from "./voice";

/** Pictures of a stage taken at a chosen second, where the usual moment misses the point. Scene, then stage number from 0. */
const MOMENTS: Partial<Record<SceneId, Record<number, number>>> = {
  enter_exit: { 1: 2.35 }, move_off: { 2: 3.9 }, sudden_danger: { 2: 3.3 }, emergency_vehicle: { 2: 3.55 }, railway: { 1: 3.1 }, mountain: { 2: 4.4 },
};
const W = 1080, BACK = "#1e3a5f";
const place = (l: Lesson) => placeOf(l.scene.startsWith("m_") ? "moto" : "car", l);

function text(ctx: SKRSContext2D, words: string, x: number, y: number, size: number, color = "#fff", width = W - 80) {
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  do ctx.font = `700 ${size}px Heebo, Arial`; while (ctx.measureText(words).width > width && --size > 20);
  ctx.fillText(words, x, y);
}

function picture(l: Lesson, signs: SceneSigns): Buffer {
  const stages = SCENE_STAGES[l.scene], cell = 480, row = cell + 96;
  const canvas = createCanvas(W, 230 + Math.ceil(stages.length / 2) * row), ctx = canvas.getContext("2d");
  const one = createCanvas(SCENE_SIZE, SCENE_SIZE), small = one.getContext("2d");
  ctx.fillStyle = BACK;
  ctx.fillRect(0, 0, W, canvas.height);
  text(ctx, l.title, W / 2, 85, 64);
  text(ctx, place(l), W / 2, 160, 34, "#bfdbfe");
  stages.forEach(([from, words], i) => {
    const to = stages[i + 1]?.[0] ?? SCENE_SECONDS[l.scene];
    const late = i < stages.length - 1 ? 0.7 : 0.5; // most of a stage is over, so what it is about can be seen
    drawScene(small, l.scene, MOMENTS[l.scene]?.[i] ?? from + (to - from) * late, SCENE_SECONDS[l.scene], signs, false);
    const alone = i === stages.length - 1 && i % 2 === 0; // the last one of an odd number stands in the middle
    const x = alone ? (W - cell) / 2 : i % 2 === 0 ? W / 2 + 20 : W / 2 - 20 - cell; // from right to left
    const y = 215 + Math.floor(i / 2) * row;
    ctx.drawImage(one, x, y, cell, cell);
    text(ctx, `${i + 1}. ${words}`, x + cell / 2, y + cell + 40, 36, "#fff", cell);
  });
  return canvas.toBuffer("image/png");
}

const FPS = 30;

/** Opens a film file and returns how to add a frame and how to finish. */
function filmFile(w: number, h: number, to: string, quality: string[], sound?: string) {
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-r", String(FPS), "-i", "-", ...(sound ? ["-i", sound, "-af", "loudnorm=I=-17:TP=-1.5", "-ar", "44100", "-c:a", "aac", "-b:a", "64k"] : []), "-c:v", "libx264", "-pix_fmt", "yuv420p", ...quality, "-movflags", "+faststart", to], { stdio: ["pipe", "ignore", "inherit"] });
  const done = new Promise<void>((res, rej) => { ff.on("error", rej); ff.on("close", (c) => (c === 0 ? res() : rej(new Error("film_failed")))); });
  done.catch(() => undefined);
  ff.stdin.on("error", () => {});
  return {
    async add(ctx: SKRSContext2D) {
      const frame = Buffer.from(ctx.getImageData(0, 0, w, h).data.buffer);
      if (!ff.stdin.write(frame)) await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), done]);
    },
    async end() {
      ff.stdin.end();
      await done;
    },
  };
}

/** One film for one goal, for the lessons screen: only the animation, on the white of the card, as slow as the spoken explanation needs. */
async function siteFilm(l: Pick<Lesson, "scene">, signs: SceneSigns, dir: string) {
  const spoken = await Promise.all(NARRATION[l.scene].map(readVoice));
  const time = pace(SCENE_STAGES[l.scene], SCENE_SECONDS[l.scene], spoken.map((s) => s.samples.length / s.rate));
  const sound = join(tmpdir(), `lesson-${process.pid}-${l.scene}.wav`);
  await writeFile(sound, joinWav(spoken, time.starts, time.total));
  const size = 720, out = filmFile(size, size, join(dir, `${l.scene}.mp4`), ["-preset", "slow", "-crf", "26"], sound);
  const canvas = createCanvas(size, size), ctx = canvas.getContext("2d");
  const one = createCanvas(size, size), big = one.getContext("2d");
  big.scale(size / SCENE_SIZE, size / SCENE_SIZE);
  for (let f = 0; f < time.total * FPS; f++) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    // No fading: the first frame is what a phone shows before the film plays.
    drawScene(big, l.scene, Math.max(time.sceneTime(f / FPS), 0.35), Infinity, signs);
    ctx.drawImage(one, 0, 0);
    await out.add(ctx);
  }
  await out.end();
  await rm(sound, { force: true });
}

async function film(lessons: Lesson[], signs: SceneSigns, to: string) {
  const H = 1350, out = filmFile(W, H, to, ["-preset", "veryfast"]);
  const canvas = createCanvas(W, H), ctx = canvas.getContext("2d");
  const one = createCanvas(SCENE_SIZE * 2 - 60, SCENE_SIZE * 2 - 60), big = one.getContext("2d");
  const zoom = one.width / SCENE_SIZE;
  for (const l of lessons) {
    for (let f = 0; f < SCENE_SECONDS[l.scene] * FPS; f++) {
      ctx.fillStyle = BACK;
      ctx.fillRect(0, 0, W, H);
      text(ctx, l.title, W / 2, 110, 68);
      text(ctx, place(l), W / 2, 195, 36, "#bfdbfe");
      big.setTransform(zoom, 0, 0, zoom, 0, 0);
      drawScene(big, l.scene, f / FPS, SCENE_SECONDS[l.scene], signs);
      ctx.drawImage(one, 30, 270);
      await out.add(ctx);
    }
  }
  await out.end();
}

async function main() {
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7); // one film, to hear a voice or to see a change
  const [dir, stage] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  if (!dir) throw new Error("npm run lessons -- <folder> [stage]");
  GlobalFonts.loadFontsFromDir(process.env.FONTS_DIR || "./worker/fonts");
  const vehicle = vehicleOf(stage), ready = CARDS[vehicle].lessons.filter((l) => !stage || vehicle === "moto" || l.stage === stage);
  const signs = await sceneSigns(FILMS.map((l) => l.scene));
  await mkdir(dir, { recursive: true });
  if (process.argv.includes("--site")) {
    const left = FILMS.filter((l) => !only || l.scene === only), count = left.length;
    await Promise.all(Array.from({ length: Math.max(3, availableParallelism() >> 2) }, async () => { for (let l = left.shift(); l; l = left.shift()) await siteFilm(l, signs, dir); }));
    console.log(`${count} films`);
    return;
  }
  for (const l of ready) await writeFile(join(dir, `${[l.stage, l.chapter, l.n].filter(Boolean).join("-")} ${l.title.replace(/[\\/:*?"<>|]/g, "")}.png`), picture(l, signs));
  await film(ready, signs, join(dir, `animations${stage ? `-${stage}` : ""}.mp4`));
  console.log(`${ready.length} goals`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : "failed"); process.exit(1); });
