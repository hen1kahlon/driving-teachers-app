// Top-view situation animations drawn frame by frame. 480x480, SCENE_SECONDS long.
import type { SKRSContext2D } from "@napi-rs/canvas";
import type { SceneId } from "./visuals";

export const SCENE_SIZE = 480;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t);

function car(ctx: SKRSContext2D, x: number, y: number, rot: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-20, -38, 40, 76, 9);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.75)";
  ctx.beginPath();
  ctx.roundRect(-14, -22, 28, 18, 4);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-14, 12, 28, 12, 4);
  ctx.fill();
  ctx.restore();
}

function person(ctx: SKRSContext2D, x: number, y: number, step: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#f2b705";
  ctx.beginPath();
  ctx.ellipse(0, 0, 9 + Math.sin(step) * 2, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8a37a";
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawScene(ctx: SKRSContext2D, id: SceneId, t: number, seconds: number) {
  const S = SCENE_SIZE;
  ctx.fillStyle = "#7bb661";
  ctx.fillRect(0, 0, S, S);
  const u = t / seconds;
  if (id === "crosswalk") {
    ctx.fillStyle = "#555";
    ctx.fillRect(150, 0, 180, S);
    ctx.strokeStyle = "#fff";
    ctx.setLineDash([26, 22]);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(240, 0);
    ctx.lineTo(240, S);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#fff";
    for (let i = 0; i < 9; i++) ctx.fillRect(150, 190 + i * 11 + 0, 180, 6); // zebra stripes
    // The car brakes before the crossing while the person walks over, then drives on.
    const carY = u < 0.3 ? lerp(520, 330, ease(u / 0.3)) : u < 0.75 ? 330 : lerp(330, -60, ease((u - 0.75) / 0.25));
    car(ctx, 285, carY, 0, "#2563eb");
    const px = lerp(110, 370, (u - 0.2) / 0.55);
    person(ctx, px, 235, t * 9);
  } else {
    ctx.fillStyle = "#555";
    ctx.fillRect(190, 0, 100, S);
    ctx.fillRect(0, 190, S, 100);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 4;
    ctx.setLineDash([22, 18]);
    ctx.beginPath();
    ctx.moveTo(240, 0); ctx.lineTo(240, 185);
    ctx.moveTo(240, 295); ctx.lineTo(240, S);
    ctx.moveTo(0, 240); ctx.lineTo(185, 240);
    ctx.moveTo(295, 240); ctx.lineTo(S, 240);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#fff";
    ctx.fillRect(240, 300, 50, 6); // stop line of the car that waits
    // Blue car has priority and crosses from the right; the red car waits, then goes.
    car(ctx, lerp(560, -80, ease(u / 0.6)), 215, -Math.PI / 2, "#2563eb");
    const redY = u < 0.25 ? lerp(520, 345, ease(u / 0.25)) : u < 0.62 ? 345 : lerp(345, -60, ease((u - 0.62) / 0.38));
    car(ctx, 265, redY, 0, "#dc2626");
  }
}
