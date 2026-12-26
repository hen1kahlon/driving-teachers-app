// What the situation animations are drawn from: cars, people, roads, looks and captions. The canvas is 480x480.
import type { SKRSContext2D } from "@napi-rs/canvas";

export const S = 480;
export const ROAD = "#4b5563", GRASS = "#7bb661", LINE = "#ffffff", BLUE = "#2563eb", RED = "#dc2626", GREY = "#94a3b8";

export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t);
/** 0 to 1 while t goes from a to b, with a soft start and end. */
export const step = (t: number, a: number, b: number) => ease((t - a) / (b - a));
/** 0 to 1 while t goes from 0 to `end`: fast first and slowing down to a stop. */
export const brake = (t: number, end: number) => 1 - (1 - clamp(t / end)) ** 2;
/** 1 between a and b, with a short fade on both sides. */
export const during = (t: number, a: number, b: number) => step(t, a, a + 0.2) - step(t, b, b + 0.2);

/** A car seen from above. Rotation 0 drives up. */
export function car(ctx: SKRSContext2D, x: number, y: number, rot: number, color: string, on: { blinkLeft?: boolean; blinkRight?: boolean; braking?: boolean; reversing?: boolean } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const box = (bx: number, by: number, w: number, h: number, r: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, r);
    ctx.fill();
  };
  box(-20, -34, 44, 76, 10, "rgba(0,0,0,.25)"); // shadow
  for (const [wx, wy] of [[-23, -26], [17, -26], [-23, 12], [17, 12]]) box(wx, wy, 6, 16, 2, "#111827");
  box(-27, -14, 8, 6, 2, color); // mirrors
  box(19, -14, 8, 6, 2, color);
  box(-20, -38, 40, 76, 10, color);
  box(-15, -20, 30, 16, 4, "#dbeafe");
  box(-15, 16, 30, 11, 4, "#dbeafe");
  box(-17, -37, 9, 5, 2, "#fef9c3");
  box(8, -37, 9, 5, 2, "#fef9c3");
  const rear = on.braking ? "#ff2d2d" : on.reversing ? "#ffffff" : "#7f1d1d";
  box(-17, 33, 9, 5, 2, rear);
  box(8, 33, 9, 5, 2, rear);
  if (on.blinkLeft) for (const by of [-39, 31]) box(-23, by, 11, 9, 4, "#fb923c");
  if (on.blinkRight) for (const by of [-39, 31]) box(12, by, 11, 9, 4, "#fb923c");
  ctx.restore();
}

export function person(ctx: SKRSContext2D, x: number, y: number, walk: number) {
  ctx.save();
  ctx.translate(x, y);
  const swing = Math.sin(walk) * 7;
  const oval = (ox: number, oy: number, rx: number, ry: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(ox, oy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  oval(swing, -5, 7, 4, "#1f2937"); // feet
  oval(-swing, 5, 7, 4, "#1f2937");
  oval(0, 0, 9, 16, "#f59e0b");
  oval(0, 0, 8, 8, "#7c4a2d");
  ctx.restore();
}

/** A see-through slice that shows where the driver looks. Degrees, 0 = up, clockwise. */
export function gaze(ctx: SKRSContext2D, x: number, y: number, from: number, to: number, r: number, alpha: number, color = "250,204,21") {
  if (alpha <= 0) return;
  const rad = (d: number) => ((d - 90) * Math.PI) / 180;
  ctx.fillStyle = `rgba(${color},${0.55 * alpha})`;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, r, rad(from), rad(to));
  ctx.closePath();
  ctx.fill();
}

export function dashes(ctx: SKRSContext2D, x1: number, y1: number, x2: number, y2: number, offset = 0) {
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 22]);
  ctx.lineDashOffset = offset;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** The words of the current stage, on a dark strip at the bottom: the last stage that began. */
export function caption(ctx: SKRSContext2D, t: number, stages: [number, string][]) {
  const now = stages.filter(([at]) => t >= at).pop();
  if (!now) return;
  ctx.save();
  ctx.fillStyle = "rgba(17,24,39,.88)";
  ctx.fillRect(0, S - 62, S, 62);
  ctx.fillStyle = "#fff";
  ctx.font = "700 32px Heebo, Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "rtl";
  ctx.fillText(now[1], S / 2, S - 29);
  ctx.restore();
}

/** Two crossing roads. `y` is the top of the road that goes across. */
export function crossroads(ctx: SKRSContext2D, y: number) {
  ctx.fillStyle = ROAD;
  ctx.fillRect(170, 0, 140, S);
  ctx.fillRect(0, y, S, 140);
  dashes(ctx, 240, 0, 240, y - 6);
  dashes(ctx, 240, y + 150, 240, S);
  dashes(ctx, 0, y + 70, 164, y + 70);
  dashes(ctx, 316, y + 70, S, y + 70);
  ctx.fillStyle = LINE;
  ctx.fillRect(243, y + 146, 64, 8); // stop line of the lane that drives up
}

/** Whether a turn signal is lit at this moment. */
export const blink = (t: number) => Math.floor(t * 3.2) % 2 === 0;

export type Point = [number, number];
/** A smooth line through the points. `at(p)` gives the place and the driving direction, p from 0 to 1. */
export function route(points: Point[]) {
  const line: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    for (let k = 0; k < 24; k++) {
      const u = k / 24;
      const mix = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * u + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * u * u + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * u ** 3);
      line.push([mix(0), mix(1)]);
    }
  }
  line.push(points[points.length - 1]);
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = far[far.length - 1];
  const place = (d: number): Point => {
    const want = Math.min(total, Math.max(0, d));
    const i = Math.max(1, far.findIndex((f) => f >= want));
    const u = (want - far[i - 1]) / (far[i] - far[i - 1] || 1);
    return [lerp(line[i - 1][0], line[i][0], u), lerp(line[i - 1][1], line[i][1], u)];
  };
  return (p: number) => {
    const d = p * total, [x, y] = place(d), back = place(d - 16), front = place(d + 16); // the wheels, front and back
    return { x, y, rot: Math.atan2(front[0] - back[0], back[1] - front[1]) };
  };
}
