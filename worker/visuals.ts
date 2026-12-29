// Prepares the files for the illustrations of one video: PNGs for signs, clips with transparent corners for scenes.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import sharp from "sharp";
import type { Overlay } from "../src/lib/video/ffmpeg";
import type { SceneSigns } from "../src/lib/video/scene-kit";
import { drawScene, SCENE_SIGN, SCENE_SIZE } from "../src/lib/video/scenes";
import { signSvg } from "../src/lib/video/signs";
import { SCENE_SECONDS, type SceneId, type SignId, type Visual } from "../src/lib/video/visuals";

const ASSETS = process.env.SIGNS_DIR || "./worker/assets/signs";

async function signImage(id: SignId): Promise<Buffer> {
  const own = join(ASSETS, `${id}.png`); // the teacher's own official sign wins over our drawing
  return existsSync(own) ? readFile(own) : sharp(Buffer.from(signSvg(id))).png().toBuffer();
}

/** The official signs that these scenes draw. */
export async function sceneSigns(scenes: SceneId[]): Promise<SceneSigns> {
  const signs: SceneSigns = {};
  for (const id of scenes) {
    for (const sign of SCENE_SIGN[id] ?? []) signs[sign] ??= await loadImage(await signImage(sign));
  }
  return signs;
}

async function sceneClip(id: SceneId, seconds: number, to: string, signs: SceneSigns) {
  const fps = 30, frames = Math.round(seconds * fps);
  const ff = spawn("ffmpeg", ["-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${SCENE_SIZE}x${SCENE_SIZE}`, "-r", String(fps), "-i", "-", "-c:v", "qtrle", "-pix_fmt", "argb", to], { timeout: 10 * 60_000, killSignal: "SIGKILL" });
  const done = new Promise<void>((res, rej) => {
    ff.on("error", () => rej(new Error("scene_failed")));
    ff.on("close", (c) => (c === 0 ? res() : rej(new Error("scene_failed"))));
  });
  done.catch(() => undefined); // reported by the awaits below
  ff.stdin.on("error", () => {});
  const canvas = createCanvas(SCENE_SIZE, SCENE_SIZE);
  const ctx = canvas.getContext("2d");
  for (let f = 0; f < frames; f++) {
    drawScene(ctx, id, f / fps, seconds, signs);
    const buf = Buffer.from(ctx.getImageData(0, 0, SCENE_SIZE, SCENE_SIZE).data.buffer);
    // If ffmpeg stopped, "drain" never comes: `done` ends the wait.
    if (!ff.stdin.write(buf)) await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), done]);
  }
  ff.stdin.end();
  await done;
}

export async function prepareOverlays(visuals: Visual[], dir: string): Promise<Overlay[]> {
  const out: Overlay[] = [];
  if (visuals.some((v) => v.kind === "scene")) GlobalFonts.loadFontsFromDir(process.env.FONTS_DIR || "./worker/fonts"); // for the words inside the animations
  const signs = await sceneSigns(visuals.flatMap((v) => (v.kind === "scene" ? [v.id] : [])));
  for (const [i, v] of visuals.entries()) {
    if (v.kind === "sign") {
      const file = join(dir, `s${i}.png`);
      await writeFile(file, await signImage(v.id));
      out.push({ file, start: v.start, end: v.end, kind: "image" });
    } else {
      const file = join(dir, `c${i}.mov`);
      await sceneClip(v.id, SCENE_SECONDS[v.id], file, signs); // always the full animation; it is simply cut off if the video ends first
      out.push({ file, start: v.start, end: v.end, kind: "clip" });
    }
  }
  return out;
}
