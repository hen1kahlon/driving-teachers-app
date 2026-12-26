// Makes, for every goal of the student card that has an animation, one picture with its stages, and one video of all of them.
// npm run lessons -- <folder> [stage]      for example: npm run lessons -- private/lessons ב
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createCanvas, GlobalFonts, loadImage, type SKRSContext2D } from "@napi-rs/canvas";
import { LESSONS, STAGES_OF_CARD, type Lesson } from "../src/lib/video/lessons";
import { drawScene, SCENE_SIZE, SCENE_STAGES, type SceneSigns } from "../src/lib/video/scenes";
import { SCENE_SECONDS, type SceneId } from "../src/lib/video/visuals";

type Ready = Lesson & { scene: SceneId };
const W = 1080, BACK = "#1e3a5f";
const place = (l: Lesson) => `שלב ${l.stage}: ${STAGES_OF_CARD[l.stage as keyof typeof STAGES_OF_CARD]} · פרק ${l.chapter} · משימה ${l.n}`;

function text(ctx: SKRSContext2D, words: string, x: number, y: number, size: number, color = "#fff", width = W - 80) {
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  do ctx.font = `700 ${size}px Heebo, Arial`; while (ctx.measureText(words).width > width && --size > 20);
  ctx.fillText(words, x, y);
}

function picture(l: Ready, signs: SceneSigns): Buffer {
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
    drawScene(small, l.scene, from + (to - from) * late, SCENE_SECONDS[l.scene], signs, false);
    const alone = i === stages.length - 1 && i % 2 === 0; // the last one of an odd number stands in the middle
    const x = alone ? (W - cell) / 2 : i % 2 === 0 ? W / 2 + 20 : W / 2 - 20 - cell; // from right to left
    const y = 215 + Math.floor(i / 2) * row;
    ctx.drawImage(one, x, y, cell, cell);
    text(ctx, `${i + 1}. ${words}`, x + cell / 2, y + cell + 40, 36, "#fff", cell);
  });
  return canvas.toBuffer("image/png");
}

async function film(lessons: Ready[], signs: SceneSigns, to: string) {
  const fps = 30, H = 1350;
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(fps), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-movflags", "+faststart", to], { stdio: ["pipe", "ignore", "inherit"] });
  const done = new Promise<void>((res, rej) => { ff.on("error", rej); ff.on("close", (c) => (c === 0 ? res() : rej(new Error("film_failed")))); });
  done.catch(() => undefined);
  ff.stdin.on("error", () => {});
  const canvas = createCanvas(W, H), ctx = canvas.getContext("2d");
  const one = createCanvas(SCENE_SIZE * 2 - 60, SCENE_SIZE * 2 - 60), big = one.getContext("2d");
  const zoom = one.width / SCENE_SIZE;
  for (const l of lessons) {
    for (let f = 0; f < SCENE_SECONDS[l.scene] * fps; f++) {
      ctx.fillStyle = BACK;
      ctx.fillRect(0, 0, W, H);
      text(ctx, l.title, W / 2, 110, 68);
      text(ctx, place(l), W / 2, 195, 36, "#bfdbfe");
      big.setTransform(zoom, 0, 0, zoom, 0, 0);
      drawScene(big, l.scene, f / fps, SCENE_SECONDS[l.scene], signs);
      ctx.drawImage(one, 30, 270);
      const frame = Buffer.from(ctx.getImageData(0, 0, W, H).data.buffer);
      if (!ff.stdin.write(frame)) await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), done]);
    }
  }
  ff.stdin.end();
  await done;
}

async function main() {
  const [dir, stage] = process.argv.slice(2);
  if (!dir) throw new Error("npm run lessons -- <folder> [stage]");
  GlobalFonts.loadFontsFromDir(process.env.FONTS_DIR || "./worker/fonts");
  const assets = process.env.SIGNS_DIR || "./worker/assets/signs";
  const signs: SceneSigns = { stop: await loadImage(await readFile(join(assets, "stop.png"))), yield: await loadImage(await readFile(join(assets, "yield.png"))) };
  const ready = LESSONS.filter((l): l is Ready => !!l.scene && (!stage || l.stage === stage));
  await mkdir(dir, { recursive: true });
  for (const l of ready) await writeFile(join(dir, `${l.stage}-${l.chapter}-${l.n} ${l.title.replace(/[\\/:*?"<>|]/g, "")}.png`), picture(l, signs));
  await film(ready, signs, join(dir, "animations.mp4"));
  console.log(`${ready.length} goals, of ${LESSONS.length} on the card`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : "failed"); process.exit(1); });
