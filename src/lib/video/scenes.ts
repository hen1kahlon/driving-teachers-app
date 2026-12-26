// Top-view situation animations drawn frame by frame, on a transparent canvas with round corners.
// Each one lasts SCENE_SECONDS[id] (visuals.ts), and the times below are seconds from its start.
import type { Image, SKRSContext2D } from "@napi-rs/canvas";
import type { SceneId } from "./visuals";

/** The drawing is planned on 480x480 and enlarged to this size in the video. */
export const SCENE_SIZE = 540;
const S = 480;
const FADE = 0.25; // seconds of appearing and disappearing
const ROAD = "#4b5563", GRASS = "#7bb661", LINE = "#ffffff", BLUE = "#2563eb", RED = "#dc2626", GREY = "#94a3b8";

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t);
/** 0 to 1 while t goes from a to b, with a soft start and end. */
const step = (t: number, a: number, b: number) => ease((t - a) / (b - a));
/** 0 to 1 while t goes from 0 to `end`: fast first and slowing down to a stop. */
const brake = (t: number, end: number) => 1 - (1 - clamp(t / end)) ** 2;
/** 1 between a and b, with a short fade on both sides. */
const during = (t: number, a: number, b: number) => step(t, a, a + 0.2) - step(t, b, b + 0.2);

/** A car seen from above. Rotation 0 drives up. */
function car(ctx: SKRSContext2D, x: number, y: number, rot: number, color: string, on: { blinkLeft?: boolean; blinkRight?: boolean; braking?: boolean } = {}) {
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
  const rear = on.braking ? "#ff2d2d" : "#7f1d1d";
  box(-17, 33, 9, 5, 2, rear);
  box(8, 33, 9, 5, 2, rear);
  if (on.blinkLeft) for (const by of [-39, 31]) box(-23, by, 11, 9, 4, "#fb923c");
  if (on.blinkRight) for (const by of [-39, 31]) box(12, by, 11, 9, 4, "#fb923c");
  ctx.restore();
}

function person(ctx: SKRSContext2D, x: number, y: number, walk: number) {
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
function gaze(ctx: SKRSContext2D, x: number, y: number, from: number, to: number, r: number, alpha: number, color = "250,204,21") {
  if (alpha <= 0) return;
  const rad = (d: number) => ((d - 90) * Math.PI) / 180;
  ctx.fillStyle = `rgba(${color},${0.55 * alpha})`;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, r, rad(from), rad(to));
  ctx.closePath();
  ctx.fill();
}

function dashes(ctx: SKRSContext2D, x1: number, y1: number, x2: number, y2: number, offset = 0) {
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
function caption(ctx: SKRSContext2D, t: number, stages: [number, string][]) {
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
function crossroads(ctx: SKRSContext2D, y: number) {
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
const blink = (t: number) => Math.floor(t * 3.2) % 2 === 0;

type Point = [number, number];
/** A smooth line through the points. `at(p)` gives the place and the driving direction, p from 0 to 1. */
function route(points: Point[]) {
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

// Roundabout: traffic goes against the clock, and enters and leaves on the right.
const RING_IN = route([[268, 540], [268, 440], [268, 362]]);
const RING_BLUE = route([[268, 362], [276, 302], [301, 248], [312, 190], [298, 134], [274, 84], [268, 20], [268, -70]]);
const RING_GREY = route([[-70, 218], [60, 218], [130, 230], [182, 256], [240, 272], [298, 256], [350, 230], [420, 218], [550, 218]]);

/** Parallel parking in reverse: two equal turns, planned so that the car does not touch the parked cars. p from 0 to 1. */
const PARK = { from: 254, to: 330, y: 238, front: 100, behind: 366, turn: 110 };
function parkingPlace(p: number) {
  const { from, to, y, turn } = PARK;
  const angle = 2 * Math.acos(1 - (to - from) / (2 * turn));
  const first = p < 0.5, f = angle * (first ? p : 1 - p);
  const side = turn * (1 - Math.cos(f)), along = turn * Math.sin(f);
  const x = first ? from + side : to - side; // of the back wheels, 20 behind the middle of the car
  const back = y + 20 - (first ? 2 * turn * Math.sin(angle / 2) - along : along);
  return { x: x - 20 * Math.sin(f), y: back - 20 * Math.cos(f), rot: -f };
}


/** Official sign pictures that are part of a scene. */
export type SceneSigns = { stop?: Image; yield?: Image };
/** The sign that each scene needs. */
export const SCENE_SIGN: Partial<Record<SceneId, keyof SceneSigns>> = { stop: "stop", roundabout: "yield" };

const DRAW: Record<SceneId, (ctx: SKRSContext2D, t: number, signs: SceneSigns) => void> = {
  // The car slows down, stands still before the line, the driver looks both ways, and only then drives on.
  stop(ctx, t, signs) {
    crossroads(ctx, 60);
    const y = t < 1.5 ? lerp(520, 258, brake(t, 1.5)) : lerp(258, -60, step(t, 3.9, 5.2));
    gaze(ctx, 275, y - 20, -80, -30, 190, during(t, 1.8, 2.6));
    gaze(ctx, 275, y - 20, 30, 80, 190, during(t, 2.8, 3.6));
    car(ctx, 275, y, 0, BLUE, { braking: t > 0.4 && t < 3.9 });
    ctx.fillStyle = "#6b7280"; // the post of the sign
    ctx.fillRect(371, 290, 6, 50);
    if (signs.stop) ctx.drawImage(signs.stop, 322, 206, 104, 104);
    caption(ctx, t, [[0, "מאטים לפני הקו"], [1.5, "עצירה מלאה"], [3.9, "פנוי? ממשיכים"]]);
  },

  // Mirror, signal, blind spot, and only then the car changes lanes. A grey car passes in the blind spot meanwhile.
  lane_change(ctx, t) {
    ctx.fillStyle = ROAD;
    ctx.fillRect(110, 0, 260, S);
    ctx.fillStyle = LINE;
    ctx.fillRect(118, 0, 4, S);
    ctx.fillRect(358, 0, 4, S);
    dashes(ctx, 240, 0, 240, S, -t * 260); // the road runs back, so the car seems to drive on
    const x = lerp(300, 180, step(t, 5.5, 6.7));
    const turn = -0.16 * (step(t, 5.4, 5.8) - step(t, 6.2, 6.7));
    gaze(ctx, x - 22, 212, 180, 214, 230, during(t, 1.1, 2.2));
    gaze(ctx, x - 14, 225, 218, 285, 150, during(t, 3.4, 5.1), "248,113,113");
    car(ctx, 180, t < 3.4 ? lerp(560, 290, step(t, 0.4, 3.4)) : lerp(290, -80, step(t, 3.4, 5.2)), 0, GREY);
    car(ctx, x, 225, turn, BLUE, { blinkLeft: t > 2.4 && t < 6.7 && Math.floor(t * 3.2) % 2 === 0 });
    caption(ctx, t, [[0, "לפני שמחליפים נתיב"], [1.1, "מסתכלים במראה"], [2.4, "מאותתים"], [3.4, "בודקים שטח מת"], [5.4, "פנוי? עוברים"]]);
  },

  // The car slows down early, waits until the person is off the road, then drives on.
  crosswalk(ctx, t) {
    ctx.fillStyle = "#d6d3d1"; // pavements
    ctx.fillRect(100, 0, 280, S);
    ctx.fillStyle = ROAD;
    ctx.fillRect(150, 0, 180, S);
    dashes(ctx, 240, 0, 240, 118);
    dashes(ctx, 240, 250, 240, S);
    ctx.fillStyle = LINE;
    for (let i = 0; i < 8; i++) ctx.fillRect(156 + i * 22, 125, 13, 95); // the stripes run along the road
    const y = t < 1.8 ? lerp(530, 290, brake(t, 1.8)) : lerp(290, -60, step(t, 4.0, 5.2));
    car(ctx, 285, y, 0, BLUE, { braking: t > 0.4 && t < 4.0 });
    person(ctx, lerp(118, 362, (t - 0.9) / 2.9), 172, t > 0.9 && t < 3.8 ? t * 10 : 0);
    caption(ctx, t, [[0, "מאטים מראש"], [1.6, "נותנים זכות קדימה"], [4.0, "המעבר פנוי, ממשיכים"]]);
  },

  // The car waits for the one that is already in the roundabout, goes around, and signals right before leaving.
  roundabout(ctx, t, signs) {
    ctx.fillStyle = ROAD;
    ctx.fillRect(185, 0, 110, S);
    ctx.fillRect(0, 135, S, 110);
    const ring = (r: number, fill: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(240, 190, r, 0, Math.PI * 2);
      ctx.fill();
    };
    ring(118, ROAD);
    ring(46, LINE);
    ring(41, "#5a9a45");
    dashes(ctx, 240, 0, 240, 66);
    dashes(ctx, 240, 326, 240, S);
    dashes(ctx, 0, 190, 116, 190);
    dashes(ctx, 364, 190, S, 190);
    ctx.fillStyle = LINE;
    for (let i = 0; i < 4; i++) ctx.fillRect(244 + i * 13, 312, 8, 7); // give way line
    ctx.fillStyle = "#6b7280";
    ctx.fillRect(345, 370, 6, 44);
    if (signs.yield) ctx.drawImage(signs.yield, 306, 296, 84, 84);
    const grey = clamp((t - 0.5) / 2.9);
    if (grey > 0 && grey < 1) {
      const g = RING_GREY(grey);
      car(ctx, g.x, g.y, g.rot, GREY, { blinkRight: grey > 0.42 && grey < 0.72 && blink(t) });
    }
    const go = clamp((t - 2.9) / 3.2);
    const b = t < 2.9 ? RING_IN(brake(t, 1.5)) : RING_BLUE(go < 0.15 ? (go * go) / 0.3 : (go - 0.075) / 0.925);
    car(ctx, b.x, b.y, b.rot, BLUE, { braking: t > 0.4 && t < 2.9, blinkRight: t > 4.2 && t < 5.6 && blink(t) });
    caption(ctx, t, [[0, "מאטים לפני הכיכר"], [1.3, "נותנים זכות למי שבכיכר"], [2.9, "פנוי? נכנסים לכיכר"], [4.2, "מאותתים ימינה ויוצאים"]]);
  },

  // The car stops beside the front car, reverses in with two turns, and ends straight.
  parallel_parking(ctx, t) {
    ctx.fillStyle = "#d6d3d1"; // pavement
    ctx.fillRect(360, 0, 50, S);
    ctx.fillStyle = ROAD;
    ctx.fillRect(90, 0, 270, S);
    dashes(ctx, 205, 0, 205, S);
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 3;
    ctx.setLineDash([]);
    ctx.strokeRect(304, PARK.y - 62, 54, 124); // the free place
    car(ctx, PARK.to, PARK.front, 0, GREY);
    car(ctx, PARK.to, PARK.behind, 0, GREY);
    const start = parkingPlace(0);
    // Slows down in the middle, where the wheel is turned the other way.
    const p = 0.5 * step(t, 2.2, 3.9) + 0.5 * step(t, 4.2, 5.9);
    const c = t < 2.2 ? { x: start.x, y: lerp(530, start.y, brake(t, 1.7)), rot: 0 } : parkingPlace(p);
    const near = during(t, 1.7, 2.2);
    gaze(ctx, c.x, c.y + 30, 145, 215, 190, near); // back, where the car is about to go
    car(ctx, c.x, c.y, c.rot, BLUE, { blinkRight: t > 0.7 && t < 5.9 && blink(t), braking: (t > 0.9 && t < 2.2) || t > 5.9 });
    caption(ctx, t, [[0, "נעצרים ליד הרכב הקדמי"], [1.7, "בודקים שהדרך פנויה"], [2.3, "הגה ימינה ולאט לאחור"], [4.0, "הגה שמאלה"], [5.9, "ישרים וקרובים למדרכה"]]);
  },

  // Red, red with yellow, green: the car leaves only on green, after a look to both sides.
  traffic_light(ctx, t) {
    crossroads(ctx, 60);
    const across = clamp(t / 2.3);
    car(ctx, lerp(-60, 560, across), 165, Math.PI / 2, GREY);
    car(ctx, lerp(620, -80, across), 95, -Math.PI / 2, "#d97706");
    const y = t < 1.5 ? lerp(520, 258, brake(t, 1.5)) : lerp(258, -60, step(t, 4.7, 6.1));
    gaze(ctx, 275, y - 20, -80, -30, 190, during(t, 3.5, 3.9));
    gaze(ctx, 275, y - 20, 30, 80, 190, during(t, 4.1, 4.5));
    car(ctx, 275, y, 0, BLUE, { braking: t > 0.4 && t < 4.7 });
    ctx.fillStyle = "#111827";
    ctx.fillRect(371, 385, 8, 40);
    ctx.beginPath();
    ctx.roundRect(340, 212, 70, 180, 14);
    ctx.fill();
    const lamps: [boolean, string, string][] = [
      [t < 3.4, "#ef4444", "#4a1c1c"],
      [t >= 2.5 && t < 3.4, "#fbbf24", "#4a3a12"],
      [t >= 3.4, "#22c55e", "#143a22"],
    ];
    lamps.forEach(([lit, on, off], i) => {
      ctx.fillStyle = lit ? on : off;
      ctx.beginPath();
      ctx.arc(375, 246 + i * 56, 23, 0, Math.PI * 2);
      ctx.fill();
    });
    caption(ctx, t, [[0, "אדום: עוצרים לפני הקו"], [2.5, "אדום וצהוב: עוד לא נוסעים"], [3.4, "ירוק: בודקים שפנוי"], [4.7, "ורק אז נוסעים"]]);
  },

  // Too close, then further back, a two second count from a tree by the road, and a stop with room to spare.
  distance(ctx, t) {
    const LEAD = 80, SPEED = 82; // the road runs 164 in two seconds: exactly the space between the cars
    const slow = clamp((t - 5.6) / 1.3);
    const run = SPEED * Math.min(t, 5.6) + SPEED * 1.3 * (slow - (slow * slow) / 2);
    ctx.fillStyle = ROAD;
    ctx.fillRect(130, 0, 220, S);
    ctx.fillStyle = LINE;
    ctx.fillRect(138, 0, 4, S);
    ctx.fillRect(338, 0, 4, S);
    dashes(ctx, 240, 0, 240, S, -run);
    const y = lerp(180, 282, step(t, 1.3, 2.7)) - 60 * ease(slow);
    const far = step(t, 1.5, 2.7);
    ctx.fillStyle = far < 0.5 ? "rgba(239,68,68,.55)" : "rgba(34,197,94,.5)";
    ctx.fillRect(264, LEAD + 38, 52, y - 38 - (LEAD + 38));
    // The tree is beside the back of the front car when the count begins, and beside the blue car two seconds later.
    const tree = LEAD + 38 + run - SPEED * 3.1;
    ctx.fillStyle = "#3f7d2c";
    ctx.beginPath();
    ctx.arc(392, tree, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#56a13d";
    ctx.beginPath();
    ctx.arc(386, tree - 6, 15, 0, Math.PI * 2);
    ctx.fill();
    if (t >= 3.1 && t < 5.4) {
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(318, tree);
      ctx.lineTo(366, tree);
      ctx.stroke();
      const count = t < 4.1 ? "1" : "2";
      ctx.fillStyle = "#fff";
      ctx.font = "800 60px Heebo, Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(count, 190, 180);
    }
    car(ctx, 290, LEAD, 0, GREY, { braking: t > 5.6 });
    car(ctx, 290, y, 0, BLUE, { braking: (t > 1.3 && t < 2.3) || t > 5.8 });
    caption(ctx, t, [[0, "קרוב מדי"], [1.3, "מגדילים את המרחק"], [3.1, "סופרים שתי שניות"], [5.6, "בלם? יש זמן לעצור"]]);
  },

  // The blue car has priority and crosses from the right; the red car waits, then goes.
  intersection(ctx, t) {
    crossroads(ctx, 100);
    car(ctx, lerp(560, -80, ease(t / 2.4)), 135, -Math.PI / 2, BLUE);
    const y = t < 1 ? lerp(520, 298, brake(t, 1)) : lerp(298, -60, step(t, 2.5, 4));
    car(ctx, 275, y, 0, RED, { braking: t > 0.3 && t < 2.5 });
  },
};

export function drawScene(ctx: SKRSContext2D, id: SceneId, t: number, seconds: number, signs: SceneSigns = {}) {
  ctx.save();
  ctx.clearRect(0, 0, SCENE_SIZE, SCENE_SIZE);
  ctx.scale(SCENE_SIZE / S, SCENE_SIZE / S);
  const frame = () => {
    ctx.beginPath();
    ctx.roundRect(3, 3, S - 6, S - 6, 30);
  };
  ctx.save();
  frame();
  ctx.clip();
  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, S, S);
  DRAW[id](ctx, t, signs);
  ctx.restore();
  frame();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 6;
  ctx.stroke();
  // Appears and disappears softly: the whole picture is faded at once, so nothing shows through.
  const shown = clamp(Math.min(t, seconds - t) / FADE);
  if (shown < 1) {
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = `rgba(0,0,0,${shown})`;
    ctx.fillRect(0, 0, S, S);
  }
  ctx.restore();
}
