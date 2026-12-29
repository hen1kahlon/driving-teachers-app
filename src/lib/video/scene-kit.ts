// What the situation animations are drawn from: cars, people, roads, looks and captions. The canvas is 480x480.
import type { Image, SKRSContext2D } from "@napi-rs/canvas";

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

/** In the lessons for a motorcycle the same situations are drawn with a motorcycle in place of our own car. */
export type Ride = { own: string; dx: number; draw: (ctx: SKRSContext2D, x: number, y: number, rot: number, on: { blinkLeft?: boolean; blinkRight?: boolean; braking?: boolean }) => void };
let ride: Ride | null = null;
export const riding = () => ride !== null;
export function withRide(next: Ride, draw: () => void) {
  ride = next;
  try { draw(); } finally { ride = null; }
}

/** A car seen from above. Rotation 0 drives up. */
export function car(ctx: SKRSContext2D, x: number, y: number, rot: number, color: string, on: { blinkLeft?: boolean; blinkRight?: boolean; braking?: boolean; reversing?: boolean } = {}) {
  if (ride && color === ride.own) return ride.draw(ctx, x + ride.dx * Math.cos(rot), y + ride.dx * Math.sin(rot), rot, on);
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

/** A road that runs up, from x1 to x2, with side lines. */
export function road(ctx: SKRSContext2D, x1: number, x2: number) {
  ctx.fillStyle = ROAD;
  ctx.fillRect(x1, 0, x2 - x1, S);
  ctx.fillStyle = LINE;
  ctx.fillRect(x1 + 8, 0, 4, S);
  ctx.fillRect(x2 - 12, 0, 4, S);
}

/** A street with a pavement on the right, where cars park at x = 330. */
export function street(ctx: SKRSContext2D) {
  ctx.fillStyle = "#d6d3d1";
  ctx.fillRect(360, 0, 50, S);
  ctx.fillStyle = ROAD;
  ctx.fillRect(90, 0, 270, S);
  dashes(ctx, 205, 0, 205, S);
}

/** Starts gently and drives away at full speed. */
export const leave = (t: number, a: number, b: number) => { const p = clamp((t - a) / (b - a)); return p < 0.3 ? (p * p) / 0.51 : (p - 0.15) / 0.85; };

/** A road along a route, for bends. */
export function thickRoad(ctx: SKRSContext2D, along: ReturnType<typeof route>, width: number) {
  for (const [w, color] of [[width, LINE], [width - 10, ROAD]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) { const m = along(i / 90); if (i) ctx.lineTo(m.x, m.y); else ctx.moveTo(m.x, m.y); }
    ctx.stroke();
  }
}

export function write(ctx: SKRSContext2D, words: string, x: number, y: number, size: number, color = "#fff") {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px Heebo, Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = /[\u0590-\u05FF]/.test(words) ? "rtl" : "ltr";
  ctx.fillText(words, x, y);
  ctx.restore();
}

/** A speedometer, 0 to 120. */
export function gauge(ctx: SKRSContext2D, x: number, y: number, r: number, speed: number) {
  const angle = (v: number) => Math.PI * (0.8 + (1.4 * v) / 120);
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 3;
  ctx.stroke();
  for (let v = 0; v <= 120; v += 20) {
    const a = angle(v);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const a = angle(speed);
  ctx.strokeStyle = "#fb923c";
  ctx.lineWidth = r * 0.06;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72);
  ctx.stroke();
  write(ctx, String(Math.round(speed)), x, y + r * 0.45, r * 0.42);
}

/** Official sign pictures that are part of a scene. */
export type SceneSign = "stop" | "yield" | "speed_50";
export type SceneSigns = Partial<Record<SceneSign, Image>>;

export function box(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
export function disc(ctx: SKRSContext2D, x: number, y: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
export function line(ctx: SKRSContext2D, points: [number, number][], width: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
}
/** A yellow frame around what is being spoken about. */
export function focus(ctx: SKRSContext2D, t: number, x: number, y: number, w: number, h: number) {
  const grow = 3 * Math.sin(t * 6);
  ctx.strokeStyle = "#fde047";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(x - w / 2 - grow, y - h / 2 - grow, w + 2 * grow, h + 2 * grow, 22);
  ctx.stroke();
}
