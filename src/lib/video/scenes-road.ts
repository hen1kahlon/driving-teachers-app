// Animations for stage B of the student card, "the road": looking, keeping right, turns, reversing and parking.
import type { SKRSContext2D } from "@napi-rs/canvas";
import { blink, BLUE, brake, car, clamp, crossroads, dashes, during, ease, gaze, GREY, lerp, LINE, person, ROAD, route, S, step } from "./scene-kit";

type Draw = (ctx: SKRSContext2D, t: number) => void;

/** A road that runs up, from x1 to x2, with side lines. */
function road(ctx: SKRSContext2D, x1: number, x2: number) {
  ctx.fillStyle = ROAD;
  ctx.fillRect(x1, 0, x2 - x1, S);
  ctx.fillStyle = LINE;
  ctx.fillRect(x1 + 8, 0, 4, S);
  ctx.fillRect(x2 - 12, 0, 4, S);
}

/** A street with a pavement on the right, where cars park at x = 330. */
function street(ctx: SKRSContext2D) {
  ctx.fillStyle = "#d6d3d1";
  ctx.fillRect(360, 0, 50, S);
  ctx.fillStyle = ROAD;
  ctx.fillRect(90, 0, 270, S);
  dashes(ctx, 205, 0, 205, S);
}

/** An arrow painted on the road: straight up, or turning right. */
function arrow(ctx: SKRSContext2D, x: number, y: number, to: "up" | "right") {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = ctx.fillStyle = LINE;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, 32);
  ctx.lineTo(0, to === "up" ? -12 : 0);
  if (to === "right") ctx.lineTo(8, 0);
  ctx.stroke();
  ctx.beginPath();
  if (to === "up") { ctx.moveTo(-13, -10); ctx.lineTo(13, -10); ctx.lineTo(0, -32); }
  else { ctx.moveTo(6, -13); ctx.lineTo(6, 13); ctx.lineTo(24, 0); }
  ctx.fill();
  ctx.restore();
}

/** Starts and ends gently. */
const between = (t: number, a: number, b: number) => step(t, a, b);
/** Starts gently and drives away at full speed. */
const leave = (t: number, a: number, b: number) => { const p = clamp((t - a) / (b - a)); return p < 0.3 ? (p * p) / 0.51 : (p - 0.15) / 0.85; };

const RIGHT = route([[275, 298], [275, 254], [290, 220], [332, 205], [420, 205], [570, 205]]);
const LEFT = route([[275, 298], [274, 240], [260, 178], [222, 143], [160, 135], [60, 135], [-80, 135]]);
const U_TURN = route([[300, 320], [300, 230], [286, 180], [240, 158], [194, 180], [180, 230], [180, 330], [180, 560]]);
const PULL_IN = route([[262, 450], [262, 390], [274, 325], [306, 255], [328, 200], [330, 160], [330, 130]]);
const CHOOSE_LANE = route([[312, 560], [308, 480], [276, 400], [245, 330], [241, 290], [241, 255]]);
const BACK_RIGHT = route([[275, 90], [275, 180], [282, 236], [318, 270], [370, 275], [410, 275]]);
const BACK_BAY = route([[200, 95], [200, 165], [212, 222], [254, 256], [310, 260], [352, 260]]);
const PULL_OUT = route([[330, 245], [320, 212], [286, 168], [256, 118], [246, 50], [246, -80]]); // 9 away from the parked car

export const ROAD_SCENES = {
  // The eyes keep moving: far ahead, each mirror in turn, and ahead again.
  looking(ctx, t) {
    road(ctx, 110, 370);
    dashes(ctx, 240, 0, 240, S, -t * 200);
    gaze(ctx, 300, 200, -13, 13, 230, during(t, 0.2, 1.4) + during(t, 5.3, 6.6));
    gaze(ctx, 300, 215, 171, 189, 190, during(t, 1.6, 2.6));
    gaze(ctx, 278, 215, 186, 214, 190, during(t, 2.8, 3.8));
    gaze(ctx, 322, 215, 146, 174, 190, during(t, 4.0, 5.1));
    car(ctx, 300, 230, 0, BLUE);
  },

  // Too close to the middle, then back to the right side before the car from the other side arrives.
  keep_right(ctx, t) {
    road(ctx, 120, 360);
    dashes(ctx, 240, 0, 240, S, -t * 200);
    const x = lerp(262, 304, between(t, 1.5, 2.6));
    const drift = 0.12 * (between(t, 1.4, 1.8) - between(t, 2.2, 2.6));
    ctx.fillStyle = `rgba(239,68,68,${0.6 * (1 - between(t, 1.6, 2.4))})`;
    ctx.fillRect(228, 190, 24, 120);
    car(ctx, 176, lerp(-60, 560, (t - 2.2) / 2), Math.PI, GREY);
    car(ctx, x, 250, drift, BLUE);
  },

  // Signal, mirror, and a slow stop close to the pavement.
  stop_side(ctx, t) {
    street(ctx);
    const c = PULL_IN(brake(t, 4.3));
    gaze(ctx, c.x + 18, c.y, 148, 182, 170, during(t, 1.2, 2.1));
    car(ctx, c.x, c.y, t > 4.2 ? 0 : c.rot, BLUE, { blinkRight: t < 4.6 && blink(t), braking: t > 2.6 });
  },

  // Slows down, takes the lane that goes straight, looks both ways and crosses.
  junction_approach(ctx, t) {
    ctx.fillStyle = ROAD;
    ctx.fillRect(130, 0, 220, S);
    ctx.fillRect(0, 60, S, 140);
    ctx.fillStyle = LINE;
    ctx.fillRect(202, 206, 5, S);
    ctx.fillRect(207, 206, 135, 8);
    dashes(ctx, 202, 0, 202, 54);
    dashes(ctx, 278, 222, 278, S);
    dashes(ctx, 0, 130, 124, 130);
    dashes(ctx, 356, 130, S, 130);
    arrow(ctx, 241, 370, "up");
    arrow(ctx, 312, 370, "right");
    const c = t < 2.2 ? CHOOSE_LANE(brake(t, 2.2)) : { x: 241, y: lerp(255, -70, leave(t, 3.9, 5.5)), rot: 0 };
    gaze(ctx, 241, c.y - 20, -80, -30, 190, during(t, 2.3, 2.9));
    gaze(ctx, 241, c.y - 20, 30, 80, 190, during(t, 3.1, 3.7));
    car(ctx, c.x, c.y, c.rot, BLUE, { braking: t > 0.4 && t < 3.9, blinkLeft: t < 1.5 && blink(t) });
  },

  // A right turn: the person who crosses the side road goes first.
  turn_right(ctx, t) {
    crossroads(ctx, 100);
    ctx.fillStyle = LINE;
    for (let i = 0; i < 8; i++) ctx.fillRect(330, 106 + i * 17, 46, 10);
    const c = t < 1.5 ? { x: 275, y: lerp(530, 298, brake(t, 1.5)), rot: 0 } : RIGHT(leave(t, 3.6, 5.7));
    car(ctx, c.x, c.y, c.rot, BLUE, { braking: t > 0.4 && t < 3.6, blinkRight: t < 4.7 && blink(t) });
    ctx.save();
    ctx.translate(353, lerp(80, 262, (t - 0.8) / 2.7));
    ctx.rotate(Math.PI / 2);
    person(ctx, 0, 0, t > 0.8 && t < 3.5 ? t * 10 : 0);
    ctx.restore();
  },

  // A left turn: the car from the other side goes first.
  turn_left(ctx, t) {
    crossroads(ctx, 100);
    const c = t < 1.5 ? { x: 275, y: lerp(530, 298, brake(t, 1.5)), rot: 0 } : LEFT(leave(t, 3.2, 5.6));
    car(ctx, 205, lerp(-60, 560, (t - 0.8) / 2.3), Math.PI, GREY);
    gaze(ctx, 270, 275, -28, 0, 190, during(t, 1.6, 2.8));
    car(ctx, c.x, c.y, c.rot, BLUE, { braking: t > 0.4 && t < 3.2, blinkLeft: t < 4.8 && blink(t) });
  },

  // A U-turn on a road with a broken middle line, after the road is clear in front and behind.
  u_turn(ctx, t) {
    road(ctx, 110, 370);
    dashes(ctx, 240, 0, 240, S);
    const c = t < 1.6 ? { x: 300, y: lerp(540, 320, brake(t, 1.6)), rot: 0 } : U_TURN(leave(t, 3.4, 6.2));
    car(ctx, 180, lerp(-60, 560, (t - 0.6) / 2.2), Math.PI, GREY);
    gaze(ctx, 300, 300, -30, 5, 200, during(t, 1.7, 2.4));
    gaze(ctx, 280, 325, 182, 215, 150, during(t, 2.6, 3.2));
    car(ctx, c.x, c.y, c.rot, BLUE, { braking: t > 0.4 && t < 3.4, blinkLeft: t < 4.7 && blink(t) });
  },

  // Looks back, reverses slowly, and stops with the back of the car at the marked line.
  reverse_stop(ctx, t) {
    road(ctx, 150, 330);
    ctx.fillStyle = "#fde047";
    ctx.fillRect(168, 356, 144, 9);
    const y = lerp(90, 314, between(t, 1.3, 3.7));
    gaze(ctx, 240, y + 30, 158, 202, 200, during(t, 0.4, 3.2));
    car(ctx, 240, y, 0, BLUE, { reversing: t > 0.6 && t < 3.6, braking: t > 3.2 || t < 0.6 });
  },

  // Reverses into the side road on the right, close to the corner, and straightens the wheel.
  reverse_turn(ctx, t) {
    ctx.fillStyle = ROAD;
    ctx.fillRect(170, 0, 140, S);
    ctx.fillRect(300, 240, 180, 140);
    dashes(ctx, 240, 0, 240, S);
    dashes(ctx, 320, 310, S, 310);
    const c = BACK_RIGHT(between(t, 1.5, 4.8));
    gaze(ctx, 275, 120, 140, 215, 190, during(t, 0.3, 1.2));
    car(ctx, c.x, c.y, c.rot + Math.PI, BLUE, { reversing: t > 0.4 && t < 4.8, blinkRight: t < 4.4 && blink(t), braking: t > 4.7 });
  },

  // Passes the free place, looks back, and reverses into it between two parked cars.
  reverse_bay(ctx, t) {
    ctx.fillStyle = ROAD;
    ctx.fillRect(90, 0, 320, S);
    ctx.fillStyle = LINE;
    for (let i = 0; i < 7; i++) ctx.fillRect(302, 41 + i * 63, 104, 4);
    car(ctx, 354, 197, -Math.PI / 2, GREY);
    car(ctx, 354, 323, -Math.PI / 2, GREY);
    car(ctx, 354, 72, -Math.PI / 2, "#d97706");
    const c = t < 1.6 ? { x: 200, y: lerp(540, 95, brake(t, 1.6)), rot: 0 } : BACK_BAY(between(t, 2.7, 5.6));
    gaze(ctx, 200, 120, 125, 215, 200, during(t, 1.7, 2.5));
    car(ctx, c.x, c.y, t < 1.6 ? 0 : c.rot + Math.PI, BLUE, { blinkRight: t > 0.6 && t < 5 && blink(t), reversing: t > 2.4 && t < 5.5, braking: t > 5.4 || (t > 0.8 && t < 2.4) });
  },

  // Between two parked cars: a little back, a look to the road, and out to the left.
  leave_blocked(ctx, t) {
    street(ctx);
    car(ctx, 330, 100, 0, GREY);
    car(ctx, 330, 334, 0, GREY);
    car(ctx, 248, lerp(560, -80, ease((t - 1.3) / 2)), 0, "#d97706");
    const c = t < 3.5 ? { x: 330, y: lerp(210, 245, between(t, 0.4, 1.4)), rot: 0 } : PULL_OUT(leave(t, 3.5, 5.7));
    gaze(ctx, 312, 240, 188, 250, 190, during(t, 1.7, 3.1));
    car(ctx, c.x, c.y, c.rot, BLUE, { reversing: t < 1.4, blinkLeft: t > 1.5 && t < 5 && blink(t) });
  },
} satisfies Record<string, Draw>;
