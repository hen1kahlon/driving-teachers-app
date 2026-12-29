// What the motorcycle animations are drawn from: the motorcycle from above, from the side, and its controls. The canvas is 480x480.
import type { SKRSContext2D } from "@napi-rs/canvas";
import { blink, box, clamp, disc, focus, gauge, line, S, write } from "./scene-kit";

const DARK = "#111827", METAL = "#94a3b8", JACKET = "#334155", SKIN = "#e0ac7e", OFF = "#475569", BIKE = "#2563eb";

export type BikeOn = { blinkLeft?: boolean; blinkRight?: boolean; braking?: boolean; lean?: number; pillion?: boolean; oneHand?: boolean; foot?: boolean };

/** A motorcycle and its rider from above. Rotation 0 rides up. `lean` from -1 (left) to 1 (right). */
export function motorcycle(ctx: SKRSContext2D, x: number, y: number, rot: number, on: BikeOn = {}) {
  const lean = (on.lean ?? 0) * 8;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  box(ctx, -9, -30, 24, 70, 10, "rgba(0,0,0,.22)"); // shadow
  box(ctx, -4, -38, 8, 22, 4, DARK);
  box(ctx, -5, 16, 10, 22, 4, DARK);
  line(ctx, [[-17 + lean * 0.5, -15], [17 + lean * 0.5, -15]], 4, METAL);
  for (const side of [-1, 1]) disc(ctx, side * 18 + lean * 0.5, -22, 4, "#1e293b"); // mirrors
  box(ctx, -8 + lean * 0.5, -25, 16, 26, 7, BIKE);
  box(ctx, -7 + lean * 0.4, 0, 14, 34, 6, "#1e3a8a");
  box(ctx, -5 + lean * 0.5, -29, 10, 6, 3, "#fef9c3");
  box(ctx, -6, 32, 12, 6, 2, on.braking ? "#ff2d2d" : "#7f1d1d");
  if (on.pillion) {
    ctx.fillStyle = "#b45309";
    ctx.beginPath();
    ctx.ellipse(lean, 22, 14, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    disc(ctx, lean, 19, 9, "#f8fafc");
  }
  if (on.foot) for (const side of [-1, 1]) line(ctx, [[side * 8, 10], [side * 19, 8]], 7, DARK);
  line(ctx, [[-12 + lean, 4], [-16 + lean * 0.5, -13]], 6, JACKET);
  line(ctx, on.oneHand ? [[12 + lean, 4], [34 + lean, 10]] : [[12 + lean, 4], [16 + lean * 0.5, -13]], on.oneHand ? 8 : 6, JACKET);
  if (on.oneHand) disc(ctx, 38 + lean, 11, 6, "#f97316");
  ctx.fillStyle = JACKET;
  ctx.beginPath();
  ctx.ellipse(lean, 4, 15, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  disc(ctx, lean, 0, 10, "#f8fafc"); // helmet
  box(ctx, -7 + lean, -9, 14, 5, 2, DARK); // visor
  if (on.blinkLeft) for (const by of [-23, 27]) box(ctx, -17, by, 9, 8, 4, "#fb923c");
  if (on.blinkRight) for (const by of [-23, 27]) box(ctx, 8, by, 9, 8, 4, "#fb923c");
  ctx.restore();
}

export type SideOn = {
  rider?: boolean; feetDown?: boolean; pillion?: number; load?: boolean; roll?: number; engine?: boolean; braking?: boolean;
  stand?: "side" | "center"; lift?: number; scale?: number; degrees?: number; lights?: boolean; back?: number;
};

/** A motorcycle from the side, riding to the right. `x, y` is the ground between the wheels. */
export function bikeSide(ctx: SKRSContext2D, x: number, y: number, s: SideOn = {}) {
  const k = s.scale ?? 1.5, lift = s.lift ?? 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-(s.degrees ?? 0) * Math.PI) / 180);
  ctx.scale(k, k);
  if (s.stand === "side") line(ctx, [[-6, -44], [-24, -2]], 6, "#f59e0b");
  if (s.stand === "center") line(ctx, [[-14, -48 - lift], [-10 - 22 * (1 - lift / 9), -2]], 7, "#f59e0b");
  ctx.translate(0, -lift);
  for (const wx of [-68, 72]) {
    disc(ctx, wx, -34, 34, DARK);
    disc(ctx, wx, -34, 24, "#cbd5e1");
    disc(ctx, wx, -34, 20, "#475569");
    ctx.save();
    ctx.translate(wx, -34);
    ctx.rotate((s.roll ?? 0) / 34 / k);
    for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI / 3); box(ctx, -1.5, -22, 3, 44, 0, "#cbd5e1"); }
    ctx.restore();
    disc(ctx, wx, -34, 9, METAL); // brake disc
  }
  line(ctx, [[-68, -34], [-10, -48]], 7, "#64748b");
  line(ctx, [[72, -34], [50, -112]], 8, METAL);
  box(ctx, -26, -78, 54, 42, 8, "#64748b"); // engine
  for (let i = 0; i < 4; i++) box(ctx, -20, -72 + i * 8, 42, 3, 0, "#334155");
  line(ctx, [[16, -40], [-20, -34], [-88, -48]], 9, METAL); // exhaust
  line(ctx, [[-18, -104], [-78, -108]], 15, "#1e293b"); // seat
  ctx.fillStyle = BIKE;
  ctx.beginPath();
  ctx.moveTo(-20, -84); ctx.lineTo(-14, -108); ctx.quadraticCurveTo(18, -128, 48, -114); ctx.lineTo(42, -82);
  ctx.fill();
  box(ctx, -92, -108, 12, 9, 3, s.braking || s.lights ? "#ff2d2d" : "#7f1d1d");
  disc(ctx, 62, -106, 11, s.engine || s.lights ? "#fde047" : "#e2e8f0");
  line(ctx, [[48, -112], [34, -130]], 6, DARK);
  line(ctx, [[42, -122], [48, -146]], 3, DARK);
  box(ctx, 42, -156, 10, 14, 4, "#1e293b"); // mirror
  if (s.engine) for (let i = 0; i < 3; i++) disc(ctx, -98 - i * 11, -50 - i * 3, 4 + i * 2, `rgba(148,163,184,${0.55 - i * 0.15})`);
  if (s.load) {
    box(ctx, -96, -146, 42, 32, 5, "#a16207");
    for (const lx of [-86, -66]) line(ctx, [[lx, -147], [lx, -104]], 4, "#dc2626");
  }
  const person = (hip: [number, number], shoulder: [number, number], hand: [number, number], knee: [number, number], foot: [number, number], coat: string) => {
    line(ctx, [hip, knee, foot], 15, "#1f2937");
    line(ctx, [foot, [foot[0] + 11, foot[1] + 1]], 10, DARK);
    line(ctx, [hip, shoulder], 26, coat);
    line(ctx, [shoulder, [(shoulder[0] + hand[0]) / 2 - 1, (shoulder[1] + hand[1]) / 2 + 10], hand], 11, coat);
    disc(ctx, hand[0], hand[1], 6, DARK); // glove
    const hx = shoulder[0] + 9, hy = shoulder[1] - 27;
    disc(ctx, hx, hy, 19, "#f8fafc");
    box(ctx, hx + 4, hy - 8, 16, 12, 5, DARK); // visor
  };
  const p = clamp(s.pillion ?? 0);
  if (p > 0) {
    ctx.save();
    ctx.globalAlpha *= p;
    ctx.translate(-26 * (1 - p), -26 * (1 - p));
    person([-56, -120], [-44, -160], [-14, -130], [-24, -98], [-34, -58], "#b45309");
    ctx.restore();
  }
  if (s.rider) {
    const b = s.back ?? 0;
    person([-18 - b, -120], [4 - b * 1.6, -166], [34, -131], s.feetDown ? [12, -70] : [22, -98], s.feetDown ? [0, -6 + lift] : [2, -54], JACKET);
  }
  ctx.restore();
}

/** The floor and the sky of a picture from the side. Positive degrees go up. */
export function sideGround(ctx: SKRSContext2D, y = 372, degrees = 0) {
  box(ctx, 0, 0, S, S, 0, "#cfe3f5");
  ctx.save();
  ctx.translate(S / 2, y);
  ctx.rotate((-degrees * Math.PI) / 180);
  box(ctx, -500, 0, 1000, 500, 0, "#7bb661");
  box(ctx, -500, 0, 1000, 30, 0, "#4b5563");
  ctx.restore();
}

export type Bars = {
  speed?: number; gear?: string; clutch?: number; brake?: number; rear?: number; gas?: number; engine?: boolean; kill?: boolean; key?: boolean; shift?: "up" | "down"; signal?: boolean; high?: boolean; warn?: boolean;
  focus?: ("gauge" | "gear" | "clutch" | "brake" | "gas" | "kill" | "start" | "shift" | "rear" | "lamps")[];
};
const AT = { gauge: [240, 88, 170, 168], gear: [384, 78, 92, 112], clutch: [92, 224, 156, 100], brake: [388, 224, 156, 100], gas: [388, 262, 156, 76], kill: [292, 226, 54, 54], start: [292, 282, 54, 54], shift: [112, 356, 190, 104], rear: [368, 356, 190, 104], lamps: [96, 80, 150, 122] } as const;

/** What the rider sees and uses: clock, gear, levers on the handlebar, and the two pedals. */
export function bars(ctx: SKRSContext2D, t: number, s: Bars) {
  box(ctx, 0, 0, S, S, 0, "#1f2937");
  gauge(ctx, 240, 88, 74, s.speed ?? 0);
  box(ctx, 346, 32, 76, 78, 12, DARK);
  write(ctx, s.gear ?? "N", 384, 74, 52, (s.gear ?? "N") === "N" ? "#22c55e" : "#fff");
  write(ctx, "הילוך", 384, 124, 18, "#cbd5e1");
  const lamp = (x: number, y: number, on: boolean, color: string, sign: string) => { disc(ctx, x, y, 20, on ? color : OFF); write(ctx, sign, x, y + 2, 20); };
  lamp(66, 54, !s.gear || s.gear === "N", "#16a34a", "N");
  lamp(126, 54, Boolean(s.signal) && blink(t), "#16a34a", "⇄");
  lamp(66, 106, Boolean(s.high), "#2563eb", "≡");
  lamp(126, 106, Boolean(s.warn), "#dc2626", "!");
  line(ctx, [[24, 264], [170, 264], [205, 244], [275, 244], [310, 264], [456, 264]], 13, METAL);
  box(ctx, 18, 248, 118, 32, 12, DARK);
  box(ctx, 344, 248, 118, 32, 12, DARK);
  const gas = clamp(s.gas ?? 0);
  for (let i = 0; i < 6; i++) box(ctx, 354 + i * 17, 251 + ((i % 2) * 6 + gas * 9) % 9, 9, 18, 2, "#334155"); // the grip turns
  const pull = (v: number) => 208 + 30 * clamp(v);
  line(ctx, [[148, 240], [122, pull(s.clutch ?? 0)], [30, pull(s.clutch ?? 0) + 2]], 9, (s.clutch ?? 0) > 0.1 ? "#fbbf24" : "#e2e8f0");
  line(ctx, [[332, 240], [358, pull(s.brake ?? 0)], [450, pull(s.brake ?? 0) + 2]], 9, (s.brake ?? 0) > 0.1 ? "#ef4444" : "#e2e8f0");
  write(ctx, "מצמד", 84, 186, 21, "#cbd5e1");
  write(ctx, "בלם קדמי", 396, 186, 21, "#cbd5e1");
  write(ctx, "גז", 330, 300, 20, "#cbd5e1");
  box(ctx, 350, 292, 106, 14, 7, OFF);
  if (gas > 0.02) box(ctx, 350, 292, 106 * gas, 14, 7, "#22c55e");
  disc(ctx, 292, 226, 17, s.kill ? "#dc2626" : "#16a34a"); // emergency switch
  write(ctx, s.kill ? "✕" : "↻", 292, 228, 21);
  disc(ctx, 292, 282, 17, s.engine ? "#16a34a" : OFF);
  write(ctx, "⚡", 292, 283, 18);
  box(ctx, 214, 262, 52, 22, 6, s.key === false ? OFF : "#b45309");
  write(ctx, s.key === false ? "OFF" : "ON", 240, 274, 15);
  const bend = s.shift === "up" ? -9 : s.shift === "down" ? 9 : 0;
  line(ctx, [[150, 350], [74, 350 + bend]], 11, s.shift ? "#fbbf24" : METAL);
  disc(ctx, 150, 350, 8, "#64748b");
  if (s.shift) write(ctx, s.shift === "up" ? "▲" : "▼", 44, 350, 26, "#fbbf24");
  write(ctx, "רגל שמאל: הילוכים", 112, 390, 19, "#cbd5e1");
  const down = 10 * clamp(s.rear ?? 0);
  line(ctx, [[330, 346], [406, 346 + down]], 11, down > 1 ? "#ef4444" : METAL);
  disc(ctx, 330, 346, 8, "#64748b");
  write(ctx, "רגל ימין: בלם אחורי", 368, 390, 19, "#cbd5e1");
  for (const f of s.focus ?? []) { const [x, y, w, h] = AT[f]; focus(ctx, t, x, y, w, h); }
}

export function cone(ctx: SKRSContext2D, x: number, y: number) {
  disc(ctx, x, y, 10, "#f97316");
  disc(ctx, x, y, 5, "#fff");
}

/** A person standing next to the motorcycle, seen from the side. The hands hold at `hand`. */
export function stander(ctx: SKRSContext2D, x: number, y: number, hand: [number, number], foot = 0) {
  line(ctx, [[x, y - 118], [x - 8, y - 6]], 22, "#1f2937");
  line(ctx, [[x, y - 118], [x + 16, y - 62], [x + 14 + foot * 10, y - 8]], 22, "#1f2937");
  line(ctx, [[x, y - 118], [x + 8, y - 206]], 38, JACKET);
  line(ctx, [[x + 8, y - 204], [(x + hand[0]) / 2, (y - 204 + hand[1]) / 2 + 16], hand], 16, "#475569");
  disc(ctx, hand[0], hand[1], 9, SKIN);
  disc(ctx, x + 18, y - 246, 27, "#f8fafc");
  box(ctx, x + 24, y - 258, 23, 18, 7, DARK);
}
