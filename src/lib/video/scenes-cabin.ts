// Animations for stage A of the student card, "operating the car": the driver's place, pedals, gear selector, slopes.
import type { SKRSContext2D } from "@napi-rs/canvas";
import { blink, BLUE, brake, car, clamp, dashes, during, gaze, gauge, GREY, lerp, LINE, person, road, ROAD, route, S, step, street, thickRoad, write } from "./scene-kit";

type Draw = (ctx: SKRSContext2D, t: number) => void;
const FOCUS = "#fde047", PANEL = "#1f2937", DARK = "#111827", OFF = "#475569";

function box(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function disc(ctx: SKRSContext2D, x: number, y: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
function line(ctx: SKRSContext2D, points: [number, number][], width: number, color: string) {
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
function focus(ctx: SKRSContext2D, t: number, x: number, y: number, w: number, h: number) {
  const grow = 3 * Math.sin(t * 6);
  ctx.strokeStyle = FOCUS;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(x - w / 2 - grow, y - h / 2 - grow, w + 2 * grow, h + 2 * grow, 22);
  ctx.stroke();
}

function steeringWheel(ctx: SKRSContext2D, x: number, y: number, r: number, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.save();
  ctx.rotate(angle);
  ctx.strokeStyle = "#e5e7eb";
  ctx.lineWidth = r * 0.17;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  line(ctx, [[-r, 0], [r, 0]], r * 0.17, "#e5e7eb");
  line(ctx, [[0, 0], [0, r]], r * 0.17, "#e5e7eb");
  disc(ctx, 0, 0, r * 0.28, "#94a3b8");
  disc(ctx, 0, -r, r * 0.09, "#ef4444"); // shows how far the wheel is turned
  ctx.restore();
  for (const side of [-1, 1]) { // hands at ten and two, as in the official course for driving teachers
    ctx.fillStyle = "#e0ac7e";
    ctx.beginPath();
    ctx.ellipse(side * r * 0.87, -r * 0.5, r * 0.15, r * 0.22, side * -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

type Cockpit = { speed?: number; wheel?: number; gear?: "P" | "R" | "N" | "D" | "M"; manual?: number; brake?: number; gas?: number; park?: boolean; engine?: boolean; lamps?: boolean; blinkLeft?: boolean; focus?: ("wheel" | "gauge" | "gear" | "start" | "park" | "brake" | "gas")[] };
const PLACE = { wheel: [102, 298, 180, 200], gauge: [115, 104, 186, 180], gear: [410, 160, 92, 268], start: [262, 72, 104, 100], park: [262, 188, 104, 100], brake: [250, 322, 96, 116], gas: [344, 322, 80, 116] } as const;

/** The driver's controls side by side: speed, wheel, start button, parking brake, gear selector and pedals. */
function cockpit(ctx: SKRSContext2D, t: number, s: Cockpit) {
  box(ctx, 0, 0, S, S, 0, PANEL);
  gauge(ctx, 115, 104, 82, s.speed ?? 0);
  if (s.lamps) { disc(ctx, 95, 150, 8, "#ef4444"); disc(ctx, 135, 150, 8, "#f59e0b"); }
  if (s.blinkLeft && blink(t)) { ctx.fillStyle = "#22c55e"; ctx.beginPath(); ctx.moveTo(98, 62); ctx.lineTo(114, 50); ctx.lineTo(114, 74); ctx.fill(); }
  steeringWheel(ctx, 102, 298, 70, s.wheel ?? 0);
  disc(ctx, 262, 66, 34, DARK);
  disc(ctx, 262, 66, 28, s.engine ? "#16a34a" : OFF);
  write(ctx, "START", 262, 67, 15);
  write(ctx, "התנעה", 262, 110, 18, "#cbd5e1");
  disc(ctx, 262, 182, 32, DARK);
  disc(ctx, 262, 182, 26, s.park ? "#dc2626" : OFF);
  write(ctx, "P", 262, 184, 30);
  write(ctx, "בלם יד", 262, 226, 18, "#cbd5e1");
  const letters = s.gear === "M" || s.manual ? ["P", "R", "N", "D", "M"] : ["P", "R", "N", "D"];
  box(ctx, 376, 34, 68, 252, 16, DARK);
  letters.forEach((l, i) => {
    const y = 66 + i * (188 / (letters.length - 1));
    if (l === s.gear) disc(ctx, 410, y, 23, "#16a34a");
    write(ctx, l === "M" && s.manual ? `M${s.manual}` : l, 410, y + 2, 28, l === s.gear ? "#fff" : "#94a3b8");
  });
  const pedal = (x: number, w: number, h: number, press: number, lit: string, name: string) => {
    const down = 10 * press;
    box(ctx, x - w / 2, 322 - h / 2 + down - 8, w, h, 8, press > 0.1 ? lit : "#64748b"); // the foot may rest above it without pressing
    for (let i = 1; i < 4; i++) box(ctx, x - w / 2 + 7, 322 - h / 2 + down - 8 + (i * h) / 4 - 2, w - 14, 4, 2, "rgba(0,0,0,.35)");
    if (press > 0.05) { // the shoe
      ctx.fillStyle = "rgba(15,23,42,.9)";
      ctx.beginPath();
      ctx.ellipse(x + 4, 336 + down, 15, 33, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    write(ctx, name, x, 397, 20, "#cbd5e1");
  };
  pedal(250, 78, 54, s.brake ?? 0, "#ef4444", "בלם");
  pedal(344, 42, 84, s.gas ?? 0, "#22c55e", "גז");
  for (const f of s.focus ?? []) { const [x, y, w, h] = PLACE[f]; focus(ctx, t, x, y, w, h); }
}

/** The driver from the side, in the seat. */
function seat(ctx: SKRSContext2D, t: number, s: { back?: number; lean?: number; rest?: number; belt?: number; bag?: number; focus?: "belt" | "rest" | "pedal" | "mirror" | "seat" }) {
  box(ctx, 0, 0, S, S, 0, "#cfe3f5");
  ctx.fillStyle = "#64748b"; // the body of the car
  ctx.beginPath();
  ctx.moveTo(0, 60); ctx.lineTo(300, 60); ctx.lineTo(452, 214); ctx.lineTo(480, 220); ctx.lineTo(480, 418); ctx.lineTo(0, 418);
  ctx.fill();
  ctx.fillStyle = "#e2e8f0"; // inside
  ctx.beginPath();
  ctx.moveTo(0, 78); ctx.lineTo(292, 78); ctx.lineTo(420, 212); ctx.lineTo(420, 396); ctx.lineTo(0, 396);
  ctx.fill();
  const x = 165 - (s.back ?? 0), y = 312, a = ((s.lean ?? 12) * Math.PI) / 180;
  const up = (l: number, forward = 0): [number, number] => [x - l * Math.sin(a) + forward * Math.cos(a), y - l * Math.cos(a) + forward * Math.sin(a)];
  line(ctx, [[x - 8, 338], [x + 88, 330]], 34, "#334155"); // seat
  line(ctx, [up(-18, -26), up(140, -26)], 32, "#334155"); // backrest
  const rest = s.rest ?? 0;
  line(ctx, [up(140, -28), up(168 - rest, -30)], 7, "#64748b");
  line(ctx, [up(160 - rest, -30), up(190 - rest, -30)], 24, "#1e293b"); // headrest
  steeringRim(ctx);
  line(ctx, [[424, 340], [408, 374]], 12, "#475569"); // pedal
  const hip: [number, number] = [x, y - 6], shoulder = up(112), head = up(168, 4), pedal: [number, number] = [404, 358];
  const knee: [number, number] = [(hip[0] + pedal[0]) / 2 + 14, 272 - (s.back ?? 0) * -0.35];
  line(ctx, [hip, knee, pedal], 26, "#1d4ed8");
  line(ctx, [pedal, [pedal[0] + 14, pedal[1] - 14]], 18, "#111827");
  line(ctx, [hip, shoulder], 44, "#f59e0b");
  line(ctx, [shoulder, [(shoulder[0] + 312) / 2, 262], [312, 226]], 17, "#d98324");
  disc(ctx, head[0], head[1], 27, "#e0ac7e");
  ctx.fillStyle = "#3f2a1d"; // hair
  ctx.beginPath();
  ctx.arc(head[0], head[1] - 3, 28, Math.PI * 0.85, Math.PI * 1.75);
  ctx.fill();
  disc(ctx, 312, 224, 9, "#e0ac7e");
  const belt = clamp(s.belt ?? 0);
  if (belt > 0) {
    const from = up(126, -8), to: [number, number] = [x + 22, y - 6];
    line(ctx, [from, [lerp(from[0], to[0], belt), lerp(from[1], to[1], belt)]], 9, "#111827");
    if (belt === 1) line(ctx, [[x - 14, y + 4], to], 9, "#111827");
  }
  box(ctx, 312, 92, 13, 30, 4, "#0f172a"); // inside mirror
  const bag = clamp(s.bag ?? 0);
  if (bag > 0) { disc(ctx, 312 - 42 * bag, 210, 48 * bag, "rgba(255,255,255,.95)"); }
  if (s.focus === "belt") focus(ctx, t, x + 2, y - 60, 100, 150);
  if (s.focus === "rest") { const [hx, hy] = up(172, -18); focus(ctx, t, hx, hy, 96, 84); }
  if (s.focus === "pedal") focus(ctx, t, 408, 358, 74, 74);
  if (s.focus === "mirror") focus(ctx, t, 318, 107, 56, 62);
}
function steeringRim(ctx: SKRSContext2D) {
  line(ctx, [[332, 258], [390, 300]], 10, "#475569");
  line(ctx, [[308, 206], [338, 270]], 11, "#1f2937");
}

/** A car from the side, on a slope. Positive degrees go up. The lights above show what the driver uses. */
function hill(ctx: SKRSContext2D, degrees: number, place: number, s: { brake?: boolean; gas?: boolean; park?: boolean; gear?: string }) {
  box(ctx, 0, 0, S, S, 0, "#cfe3f5");
  ctx.save();
  ctx.translate(240, 318);
  ctx.rotate((-degrees * Math.PI) / 180);
  box(ctx, -500, 0, 1000, 500, 0, "#7bb661");
  box(ctx, -500, 0, 1000, 34, 0, ROAD);
  for (let i = -8; i < 8; i++) box(ctx, i * 60, 15, 30, 4, 0, LINE);
  ctx.translate(place, 0);
  ctx.scale(1.25, 1.25);
  ctx.fillStyle = BLUE;
  ctx.beginPath();
  ctx.moveTo(-42, -40); ctx.lineTo(-24, -72); ctx.lineTo(26, -72); ctx.lineTo(48, -40);
  ctx.fill();
  box(ctx, -72, -44, 144, 32, 10, BLUE);
  ctx.fillStyle = "#dbeafe";
  ctx.beginPath();
  ctx.moveTo(-32, -44); ctx.lineTo(-20, -66); ctx.lineTo(0, -66); ctx.lineTo(0, -44);
  ctx.moveTo(6, -44); ctx.lineTo(6, -66); ctx.lineTo(23, -66); ctx.lineTo(38, -44);
  ctx.fill();
  box(ctx, -73, -38, 8, 12, 3, s.brake ? "#ff2d2d" : "#7f1d1d");
  box(ctx, 65, -38, 8, 10, 3, "#fef9c3");
  for (const w of [-42, 42]) {
    disc(ctx, w, -13, 14, DARK);
    disc(ctx, w, -13, 7, "#cbd5e1");
    ctx.save();
    ctx.translate(w, -13);
    ctx.rotate(place / 16);
    box(ctx, -1.5, -7, 3, 14, 0, "#475569");
    ctx.restore();
  }
  ctx.restore();
  const lamp = (x: number, on: boolean | undefined, color: string, name: string) => {
    box(ctx, x - 62, 22, 124, 46, 23, on ? color : "rgba(71,85,105,.45)");
    write(ctx, name, x, 46, 23, on ? "#fff" : "#e2e8f0");
  };
  lamp(400, s.brake, "#dc2626", "בלם רגל");
  lamp(262, s.park, "#b45309", "בלם יד");
  lamp(124, s.gas, "#16a34a", "גז");
}

const CURVE = route([[340, 560], [340, 300], [348, 228], [400, 190], [480, 184], [590, 184]]);

export const CABIN_SCENES = {
  enter_exit(ctx, t) {
    street(ctx);
    car(ctx, 224, lerp(560, -60, t < 3 ? t / 1.5 : (t - 3.3) / 1.6), 0, GREY);
    car(ctx, 330, 220, 0, BLUE);
    const open = during(t, 1.7, 2.7) + during(t, 5.2, 6.7);
    ctx.save();
    ctx.translate(309, 204);
    ctx.rotate(1.1 * open);
    box(ctx, -3, 0, 5, 34, 2, "#1e40af");
    ctx.restore();
    const inside = t < 4 ? step(t, 1.9, 2.8) : 1 - step(t, 5.4, 6.3);
    if (inside < 0.97) {
      ctx.save();
      ctx.globalAlpha *= 1 - inside * 0.8;
      ctx.translate(lerp(288, 318, inside), lerp(290, 232, inside));
      ctx.rotate(Math.PI / 2);
      person(ctx, 0, 0, inside > 0.02 && inside < 0.95 ? t * 10 : 0);
      ctx.restore();
    }
    gaze(ctx, 288, 290, 160, 215, 160, during(t, 0.2, 1.3));
    gaze(ctx, 306, 210, 184, 214, 200, during(t, 3.4, 4.8));
  },
  controls: (ctx, t) => cockpit(ctx, t, { gear: "P", park: true, brake: t >= 1.3 && t < 2.6 ? 1 : 0, gas: t >= 2.6 && t < 3.9 ? 1 : 0, wheel: t < 1.3 ? 0.5 * Math.sin(t * 5) : 0, focus: [t < 1.3 ? "wheel" : t < 2.6 ? "brake" : t < 3.9 ? "gas" : t < 5.2 ? "gear" : "park"] }),
  safety_systems: (ctx, t) => seat(ctx, t, { belt: step(t, 0.2, 1.2), bag: step(t, 3.5, 3.9) - step(t, 4.6, 4.9), focus: t < 1.7 ? "belt" : t < 3.3 ? "rest" : t < 5 ? undefined : "pedal" }),
  dashboard(ctx, t) {
    box(ctx, 0, 0, S, S, 0, PANEL);
    gauge(ctx, 140, 150, 108, lerp(0, 50, step(t, 0.2, 1.2)));
    disc(ctx, 360, 130, 74, DARK);
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#e2e8f0";
    ctx.beginPath(); ctx.arc(360, 146, 52, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    ctx.strokeStyle = "#ef4444";
    ctx.beginPath(); ctx.arc(360, 146, 52, Math.PI * 1.15, Math.PI * 1.3); ctx.stroke();
    const n = Math.PI * lerp(1.75, 1.25, step(t, 1.7, 2.9));
    line(ctx, [[360, 146], [360 + 44 * Math.cos(n), 146 + 44 * Math.sin(n)]], 5, "#fb923c");
    write(ctx, "E        F", 360, 172, 20);
    const red = t >= 3.2 && t < 4.8, green = t >= 4.8;
    disc(ctx, 90, 330, 34, red ? "#dc2626" : OFF);
    write(ctx, "!", 90, 332, 44);
    disc(ctx, 185, 330, 34, red ? "#dc2626" : OFF); // battery
    box(ctx, 167, 320, 36, 24, 3, "#fff"); box(ctx, 172, 314, 8, 8, 0, "#fff"); box(ctx, 190, 314, 8, 8, 0, "#fff");
    disc(ctx, 295, 330, 34, green && blink(t) ? "#16a34a" : OFF); // turn signal
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(272, 330); ctx.lineTo(296, 312); ctx.lineTo(296, 323); ctx.lineTo(316, 323); ctx.lineTo(316, 337); ctx.lineTo(296, 337); ctx.lineTo(296, 348); ctx.fill();
    disc(ctx, 390, 330, 34, green ? "#16a34a" : OFF); // lights
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(396, 330, 14, -Math.PI / 2, Math.PI / 2); ctx.fill();
    for (const d of [-9, 0, 9]) line(ctx, [[388, 330 + d], [370, 334 + d]], 3, "#fff");
    if (t < 1.6) focus(ctx, t, 140, 150, 236, 236);
    else if (t < 3.2) focus(ctx, t, 360, 130, 164, 164);
    else if (red) focus(ctx, t, 137, 330, 190, 94);
    else focus(ctx, t, 342, 330, 190, 94);
  },
  seating: (ctx, t) => seat(ctx, t, { back: lerp(46, 0, step(t, 0.3, 1.5)), lean: lerp(26, 12, step(t, 1.9, 3.1)), rest: lerp(32, 0, step(t, 3.5, 4.6)), belt: step(t, 6.4, 7.3), focus: t < 1.8 ? "pedal" : t < 3.4 ? undefined : t < 4.9 ? "rest" : t < 6.3 ? "mirror" : "belt" }),
  engine_start: (ctx, t) => cockpit(ctx, t, { gear: "P", park: true, brake: step(t, 1.9, 2.3), engine: t > 3.7, lamps: t > 3.3 && t < 4.7, focus: t < 1.8 ? ["gear", "park"] : t < 3.2 ? ["brake"] : t < 4.8 ? ["start"] : ["gauge"] }),
  move_off: (ctx, t) => cockpit(ctx, t, { engine: true, gear: t < 0.9 ? "P" : "D", brake: 1 - step(t, 4.6, 5), park: t < 2.4, gas: 0.6 * step(t, 5.1, 5.5), blinkLeft: t > 3.2, speed: lerp(0, 32, step(t, 4.8, 7)), focus: t < 1.8 ? ["brake", "gear"] : t < 3.2 ? ["park"] : t < 4.5 ? ["gauge"] : ["gas"] }),
  slow_stop: (ctx, t) => cockpit(ctx, t, { engine: true, gear: "D", gas: 0.7 * (1 - step(t, 0.3, 0.7)), brake: t < 3.6 ? 0.9 * step(t, 1.6, 2.1) : t < 4.9 ? 0.4 : 0.9, speed: t < 1.6 ? lerp(50, 42, step(t, 0.4, 1.6)) : t < 3.6 ? lerp(42, 9, (t - 1.6) / 2) : lerp(9, 0, (t - 3.6) / 1.3), focus: t < 1.6 ? ["gas"] : t < 5 ? ["brake"] : ["gauge"] }),
  secure_car: (ctx, t) => cockpit(ctx, t, { engine: t < 4.9, gear: t < 3.5 ? "D" : "P", brake: t < 5.3 ? 1 : 0, park: t > 1.9, focus: t < 1.5 ? ["brake"] : t < 2.9 ? ["park"] : t < 4.3 ? ["gear"] : ["start"] }),

  steer_straight(ctx, t) {
    road(ctx, 170, 410);
    dashes(ctx, 290, 0, 290, S, -t * 200);
    const sway = 1 - step(t, 2.4, 3.6);
    const swing = Math.sin(t * 3.2) * sway;
    gaze(ctx, 350, 240, -16, 16, t < 2.2 ? 70 : 215, 1);
    car(ctx, 350 + 18 * swing, 265, 0.16 * Math.cos(t * 3.2) * sway, BLUE);
    steeringWheel(ctx, 84, 200, 54, 0.7 * Math.cos(t * 3.2) * sway + 0.05 * Math.sin(t * 4));
  },
  steer_turn(ctx, t) {
    thickRoad(ctx, CURVE, 104);
    const p = lerp(0.3, 0.86, (t - 0.8) / 4.2), c = CURVE(p);
    car(ctx, c.x, c.y, c.rot, BLUE, { blinkRight: t < 3.4 && blink(t) });
    disc(ctx, 142, 210, 134, PANEL);
    steeringWheel(ctx, 142, 210, 98, 3 * (step(t, 1.6, 2.9) - step(t, 3.4, 4.6)));
  },
  manual_gear: (ctx, t) => cockpit(ctx, t, { engine: true, gear: t < 0.9 || t > 5.9 ? "D" : "M", manual: t < 2.3 ? 4 : t < 3.2 ? 3 : 2, speed: lerp(62, 40, step(t, 2.2, 5)), brake: 0, focus: t < 3.9 || t > 5.4 ? ["gear"] : ["gauge"] }),
  creep: (ctx, t) => cockpit(ctx, t, { engine: true, gear: "D", brake: t < 1.9 ? 1 - step(t, 0.3, 0.8) : t < 3.4 ? 0.06 : Math.max(0.06, 0.6 * Math.sin((t - 3.4) * 5)), speed: t < 3.4 ? lerp(0, 9, step(t, 0.5, 2.4)) : 7.5 + 1.5 * Math.cos((t - 3.4) * 5), focus: ["brake"] }),
  target_stop(ctx, t) {
    road(ctx, 150, 330);
    box(ctx, 168, 158, 144, 9, 0, FOCUS);
    const y = lerp(395, 208, step(t, 0.6, 3.6) * 0.4 + brake(t - 0.6, 3) * 0.6);
    gaze(ctx, 240, y - 20, -18, 18, 180, during(t, 0.2, 1.4));
    car(ctx, 240, y, 0, BLUE, { braking: t > 1.5 });
  },
  downhill_start: (ctx, t) => hill(ctx, -12, lerp(-105, 105, clamp((t - 3.3) / 3.4)), { brake: t < 3.3 || t > 4.4, park: t < 2.1 }),
  no_handbrake_start: (ctx, t) => hill(ctx, 4, lerp(-105, 100, clamp((t - 2.1) / 3.4)), { brake: t < 1.8, gas: t > 1.9 }),
  uphill_start: (ctx, t) => hill(ctx, 16, t < 3.8 ? -105 : lerp(-105, 100, ((t - 3.8) / 2.9) ** 1.3), { park: t < 3.8, gas: t > 1.9, brake: t < 1.2 }),
  reverse_straight(ctx, t) {
    road(ctx, 150, 330);
    const y = lerp(80, 320, step(t, 1.6, 4.4));
    gaze(ctx, 222, 95, 186, 235, 130, during(t, 0.2, 0.7));
    gaze(ctx, 258, 95, 125, 174, 130, during(t, 0.8, 1.4));
    gaze(ctx, 240, y + 30, 158, 202, 200, during(t, 1.7, 4));
    car(ctx, 240, y, 0, BLUE, { reversing: t > 1.4 && t < 4.3, braking: t < 1.4 || t > 3.9 });
  },
} satisfies Record<string, Draw>;

export const CABIN_STAGES: Record<keyof typeof CABIN_SCENES, [number, string][]> = {
  enter_exit: [[0, "בודקים שאין תנועה"], [1.6, "פותחים דלת לאט ונכנסים"], [3.3, "לפני יציאה: מראה שמאלית"], [5.1, "פנוי? פותחים לאט ויוצאים"]],
  controls: [[0, "הגה"], [1.3, "דוושת בלם"], [2.6, "דוושת גז"], [3.9, "בורר הילוכים"], [5.2, "בלם יד"]],
  safety_systems: [[0, "חגורת בטיחות"], [1.7, "משענת ראש"], [3.3, "כרית אוויר"], [5, "בלמים שלא ננעלים (ABS)"]],
  dashboard: [[0, "מד מהירות"], [1.6, "מד דלק"], [3.2, "נורה אדומה: עוצרים ובודקים"], [4.8, "ירוק: איתות ואורות"]],
  seating: [[0, "מקרבים כיסא לדוושות"], [1.8, "מכוונים משענת גב"], [3.4, "משענת ראש בגובה הראש"], [4.9, "מכוונים מראות"], [6.3, "וחוגרים"]],
  engine_start: [[0, "בורר על P, בלם יד משוך"], [1.8, "רגל על הבלם"], [3.2, "לוחצים על ההתנעה"], [4.8, "הנורות כבו? ממשיכים"]],
  move_off: [[0, "רגל על הבלם, בורר ל-D"], [1.8, "משחררים בלם יד"], [3.2, "בודקים מראות ומאותתים"], [4.5, "עוזבים בלם, גז בעדינות"]],
  slow_stop: [[0, "עוזבים את הגז"], [1.6, "בולמים בעדינות"], [3.6, "מרפים מעט לפני העצירה"], [5, "עצרנו, הרגל על הבלם"]],
  secure_car: [[0, "עצירה מלאה, רגל על הבלם"], [1.5, "מושכים בלם יד"], [2.9, "בורר ל-P"], [4.3, "מדוממים מנוע ונועלים"]],
  steer_straight: [[0, "מבט קרוב: הרכב מתנדנד"], [2.2, "מרימים את המבט רחוק"], [3.8, "תיקונים קטנים בהגה"]],
  steer_turn: [[0, "ידיים ב-10 וב-2, כמו בשעון"], [1.6, "מסובבים לקראת הפנייה"], [3.4, "מחזירים את ההגה בשליטה"]],
  manual_gear: [[0, "ירידה ארוכה: עוברים ל-M"], [1.9, "מורידים הילוך"], [3.9, "המנוע עוזר להאט"], [5.4, "בסוף חוזרים ל-D"]],
  creep: [[0, "עוזבים בלם: הרכב זז לבד"], [1.9, "הרגל נשארת מעל הבלם"], [3.4, "לחיצות קטנות שומרות על איטיות"]],
  target_stop: [[0, "בוחרים נקודת עצירה"], [1.5, "מאטים בהדרגה"], [3.4, "עוצרים בדיוק בקו"]],
  downhill_start: [[0, "רגל על הבלם"], [1.7, "משחררים בלם יד"], [3.2, "מרפים מעט: הרכב מתגלגל"], [4.6, "הבלם שולט במהירות"]],
  no_handbrake_start: [[0, "רגל ימין על הבלם"], [1.7, "עוברים בעדינות לגז"], [3.3, "נוסעים לאט, בלי קפיצות"]],
  uphill_start: [[0, "בלם יד מחזיק את הרכב"], [1.8, "לוחצים בעדינות על הגז"], [3.6, "הרכב מושך? משחררים בלם יד"], [5.2, "עולים בלי להידרדר"]],
  reverse_straight: [[0, "בודקים מסביב"], [1.6, "מבט לאחור, הגה ישר"], [3.6, "לאט, ועוצרים"]],
};
