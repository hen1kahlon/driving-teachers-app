// Animations for stages C and D of the student card, "traffic" and "tasks": speed, overtaking, shoulders, danger, night.
import type { SKRSContext2D } from "@napi-rs/canvas";
import { blink, BLUE, brake, car, clamp, dashes, during, gaze, gauge, GREY, leave, lerp, LINE, person, riding, road, ROAD, route, S, type SceneSigns, step, street, thickRoad } from "./scene-kit";

type Draw = (ctx: SKRSContext2D, t: number, signs: SceneSigns) => void;

/** How far the road ran back until now, when the speed changes. */
export function travel(t: number, speed: (at: number) => number) {
  let sum = 0;
  for (let i = 0; i < 80; i++) sum += speed(((i + 0.5) * t) / 80);
  return (sum * t) / 80;
}

function rect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}
/** Thin rain lines over the whole picture. */
function rain(ctx: SKRSContext2D, t: number, strong: number) {
  if (strong <= 0) return;
  ctx.strokeStyle = `rgba(219,234,254,${0.6 * strong})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 70; i++) {
    const x = (i * 97) % 500, y = ((i * 53 + t * 700) % 520) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 6, y + 22);
  }
  ctx.stroke();
}
/** A road that runs up with a yellow line and a shoulder on the right. */
function roadWithShoulder(ctx: SKRSContext2D, run: number) {
  rect(ctx, 90, 0, 240, S, ROAD);
  rect(ctx, 98, 0, 4, S, LINE);
  rect(ctx, 330, 0, 82, S, "#a8987c");
  ctx.fillStyle = "#8f8068"; // gravel
  for (let i = 0; i < 60; i++) ctx.fillRect(336 + ((i * 37) % 70), (((i * 71 + run) % S) + S) % S, 4, 4);
  rect(ctx, 322, 0, 6, S, "#facc15");
  dashes(ctx, 212, 0, 212, S, -run);
}

const AROUND = route([[300, 345], [298, 325], [276, 285], [232, 236], [196, 186], [184, 136], [192, 80], [228, 20], [272, -40], [300, -110]]);
const TO_SHOULDER = route([[285, 470], [287, 410], [303, 340], [337, 265], [360, 210], [368, 170], [368, 150]]);
const FROM_SHOULDER = route([[368, 150], [364, 110], [342, 50], [312, -10], [290, -70], [285, -130]]);
const HILL_ROAD = route([[150, 600], [150, 420], [186, 326], [300, 276], [346, 190], [290, 100], [236, 40], [230, -60], [230, -140]]);

export const TRAFFIC_SCENES = {
  speed(ctx, t, signs) {
    const speed = (at: number) => (at < 3.4 ? lerp(68, 50, step(at, 1.5, 2.8)) : lerp(50, 34, step(at, 3.6, 4.8)));
    const run = travel(t, (at) => speed(at) * 4);
    road(ctx, 190, 410);
    dashes(ctx, 300, 0, 300, S, -run);
    const y = -120 + run * 0.62;
    rect(ctx, 437, y + 30, 5, 50, "#6b7280");
    if (signs.speed_50) ctx.drawImage(signs.speed_50, 412, y - 26, 58, 58);
    if (t < 3.4 && signs.speed_50) ctx.drawImage(signs.speed_50, 52, 230, 84, 84);
    car(ctx, 354, 270, 0, BLUE, { braking: (t > 1.5 && t < 2.7) || (t > 3.6 && t < 4.7) });
    rain(ctx, t, step(t, 3.4, 3.8));
    gauge(ctx, 94, 112, 78, speed(t));
  },

  being_overtaken(ctx, t) {
    road(ctx, 110, 370);
    dashes(ctx, 240, 0, 240, S, -t * 200);
    const y = lerp(395, -70, step(t, 0.6, 5.2)), x = lerp(304, 178, clamp((400 - y) / 70)) + lerp(0, 126, clamp((130 - y) / 90));
    gaze(ctx, 284, 185, 186, 212, 190, during(t, 0.3, 1.3));
    car(ctx, 304, 200 + 40 * step(t, 3.4, 4.6), 0, BLUE);
    car(ctx, x, Math.max(y, -70), -0.14 * during(t, 0.7, 1.6) + 0.14 * during(t, 3.4, 4.2), "#d97706", { blinkLeft: t < 2.2 && blink(t), blinkRight: t > 3 && blink(t) });
  },

  overtaking(ctx, t) {
    road(ctx, 110, 370);
    dashes(ctx, 240, 0, 240, S, -t * 220);
    const x = lerp(304, 178, step(t, 2.9, 3.8)) + lerp(0, 126, step(t, 5.2, 6.1));
    const y = lerp(320, 170, step(t, 3, 5));
    const turn = -0.16 * (step(t, 2.9, 3.2) - step(t, 3.5, 3.8)) + 0.16 * (step(t, 5.2, 5.5) - step(t, 5.8, 6.1));
    gaze(ctx, x, y - 30, -16, 10, 260, during(t, 0.2, 1.2));
    gaze(ctx, x - 18, y - 10, 186, 214, 130, during(t, 1.5, 2));
    gaze(ctx, x - 14, y, 222, 285, 140, during(t, 2.2, 2.7), "248,113,113");
    gaze(ctx, x, y + 20, 150, 176, 220, during(t, 4.7, 5.3));
    car(ctx, 304, lerp(100, 480, step(t, 3, 6.4)), 0, GREY);
    car(ctx, x, y, turn, BLUE, { blinkLeft: t > 1.4 && t < 3.8 && blink(t), blinkRight: t > 4.8 && t < 6.1 && blink(t) });
  },

  give_way_road(ctx, t) {
    road(ctx, 120, 360);
    dashes(ctx, 240, 0, 240, S);
    rect(ctx, 272, 112, 62, 82, "#92400e"); // works in our lane
    for (let i = 0; i < 4; i++) rect(ctx, 272, 118 + i * 20, 62, 9, "#fbbf24");
    for (const [x, y] of [[272, 214], [303, 220], [334, 214]]) {
      ctx.fillStyle = "#f97316"; ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    }
    car(ctx, 180, lerp(-60, 560, (t - 0.9) / 2.4), Math.PI, GREY);
    const c = t < 1.6 ? { x: 300, y: lerp(530, 345, brake(t, 1.6)), rot: 0 } : AROUND(leave(t, 3.4, 6));
    gaze(ctx, 296, 300, -34, -8, 220, during(t, 1.7, 3));
    car(ctx, c.x, c.y, t < 3.4 ? 0 : c.rot, BLUE, { braking: t > 0.4 && t < 3.4, blinkLeft: t > 1.6 && t < 4.4 && blink(t), blinkRight: t > 4.9 && blink(t) });
  },

  curb_marks(ctx, t) {
    street(ctx);
    const i = Math.min(3, Math.floor(t / 1.9));
    const [a, b, allowed] = ([["#dc2626", "#ffffff", false], ["#2563eb", "#ffffff", true], ["#9ca3af", "#9ca3af", true], ["#dc2626", "#facc15", false]] as const)[i];
    for (let k = 0; k < 16; k++) rect(ctx, 356, k * 30, 16, 30, k % 2 ? a : b);
    car(ctx, 328, 210, 0, allowed ? BLUE : GREY);
    ctx.fillStyle = allowed ? "#16a34a" : "#dc2626";
    ctx.beginPath(); ctx.arc(190, 210, 56, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (allowed) { ctx.moveTo(164, 212); ctx.lineTo(184, 232); ctx.lineTo(218, 188); }
    else { ctx.moveTo(168, 188); ctx.lineTo(212, 232); ctx.moveTo(212, 188); ctx.lineTo(168, 232); }
    ctx.stroke();
    ctx.lineCap = "butt";
  },

  highway(ctx, t) {
    const run = t * 420;
    roadWithShoulder(ctx, run);
    car(ctx, 270, 64, 0, GREY);
    const y = lerp(210, 330, step(t, 1.8, 3));
    ctx.fillStyle = `rgba(34,197,94,${0.5 * step(t, 1.8, 2.4)})`;
    ctx.fillRect(244, 102, 52, y - 38 - 102);
    gaze(ctx, 270, y - 30, -10, 10, 250, during(t, 5.3, 6.4));
    car(ctx, 270 + 7 * Math.sin(t * 3) * during(t, 3.6, 5), y, 0.05 * Math.cos(t * 3) * during(t, 3.6, 5), BLUE);
    car(ctx, 152, lerp(560, -80, (t - 0.3) / 2), 0, "#d97706");
  },

  sudden_danger(ctx, t) {
    street(ctx);
    const y = lerp(470, 262, brake(t, 2.4));
    const bx = lerp(400, 40, (t - 0.7) / 2.4);
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(bx, 130, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(bx, 130, 9, t * 6, t * 6 + 2.6); ctx.stroke();
    ctx.save();
    ctx.translate(lerp(440, 386, step(t, 0.8, 1.6)), 130);
    ctx.scale(-1, 1);
    person(ctx, 0, 0, t < 1.6 ? t * 10 : 0);
    ctx.restore();
    if (t > 1.2) for (const x of riding() ? [279] : [264, 294]) rect(ctx, x, y + 36, 6, Math.min(80, (t - 1.2) * 90), "rgba(17,24,39,.55)"); // tyre marks
    gaze(ctx, 282, y - 20, -70, -20, 170, during(t, 3.1, 3.8));
    gaze(ctx, 282, y - 20, 20, 70, 170, during(t, 4, 4.7));
    car(ctx, 282, y, 0, BLUE, { braking: t > 1.1 });
  },

  shoulder(ctx, t) {
    roadWithShoulder(ctx, 0);
    car(ctx, 270, lerp(560, -80, (t - 2.6) / 1.9), 0, GREY);
    const c = t < 4.9 ? TO_SHOULDER(brake(t, 3)) : FROM_SHOULDER(leave(t, 4.9, 6.7));
    gaze(ctx, 350, 150, 188, 240, 200, during(t, 3.4, 4.6));
    car(ctx, c.x, c.y, t > 2.9 && t < 4.9 ? 0 : c.rot, BLUE, { braking: t > 1 && t < 3.3, blinkRight: t < 2.8 && blink(t), blinkLeft: t > 3.2 && blink(t) });
  },

  shoulder_emergency(ctx, t) {
    const run = travel(t, (at) => lerp(300, 110, step(at, 1.6, 4.4)));
    roadWithShoulder(ctx, run);
    const off = step(t, 0.2, 0.8) - step(t, 4.9, 6);
    const shake = off * 2.5 * Math.sin(t * 38);
    if (off > 0.5) for (let i = 0; i < 6; i++) { // dust behind the right wheels
      ctx.fillStyle = `rgba(214,199,168,${0.5 - i * 0.07})`;
      ctx.beginPath(); ctx.arc(344 + 5 * Math.sin(i * 2 + t * 9), 285 + i * 15, 8 + i * 2, 0, Math.PI * 2); ctx.fill();
    }
    car(ctx, lerp(280, 322, off) + shake, 240, -0.1 * during(t, 5, 5.7), BLUE, { braking: t > 3.2 && t < 4.6 && blink(t) });
  },

  mountain(ctx, t) {
    ctx.fillStyle = "#a89f8d"; // bare hillside with rocks
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) { ctx.fillStyle = i % 2 ? "#8b8272" : "#beb5a2"; ctx.beginPath(); ctx.arc((i * 131) % 480, (i * 77) % 430, 8 + (i % 4) * 5, 0, Math.PI * 2); ctx.fill(); }
    thickRoad(ctx, HILL_ROAD, 118);
    ctx.strokeStyle = LINE; // a full line: no crossing
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) { const m = HILL_ROAD(i / 80); if (i) ctx.lineTo(m.x, m.y); else ctx.moveTo(m.x, m.y); }
    ctx.stroke();
    const at = (p: number, side: number) => { const m = HILL_ROAD(p); return { x: m.x + side * Math.cos(m.rot), y: m.y + side * Math.sin(m.rot), rot: m.rot }; };
    const o = at(lerp(1, 0, (t - 0.8) / 4), -29), c = at(t < 1.8 ? lerp(0.1, 0.27, brake(t, 1.8) * 0.6 + (t / 1.8) * 0.4) : lerp(0.27, 0.97, ((t - 1.8) / 3.8) ** 1.25), 29);
    if (t > 0.8 && t < 4.8) car(ctx, o.x, o.y, o.rot + Math.PI, GREY);
    car(ctx, c.x, c.y, c.rot, BLUE, { braking: t > 0.4 && t < 1.8 });
  },

  skid(ctx, t) {
    const run = travel(t, (at) => lerp(260, 120, step(at, 0.4, 5)));
    road(ctx, 110, 370);
    dashes(ctx, 240, 0, 240, S, -run);
    ctx.fillStyle = "rgba(147,197,253,.4)"; // puddles
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(150 + ((i * 83) % 190), ((i * 131 + run) % 560) - 40, 36, 17, 0, 0, Math.PI * 2); ctx.fill(); }
    const slip = step(t, 1.6, 2.4) - step(t, 4.2, 5.4);
    gaze(ctx, 300, 220, -12, 12, 230, during(t, 4.3, 5.8));
    car(ctx, 300 - 26 * slip, 250, slip * (0.42 + 0.1 * Math.sin(t * 5)), BLUE, { braking: t < 1.2 });
    rain(ctx, t, 1);
  },

  emergency_vehicle(ctx, t) {
    road(ctx, 110, 370);
    dashes(ctx, 212, 0, 212, S);
    const x = lerp(280, 334, step(t, 1.7, 3)), y = t < 5 ? lerp(400, 190, brake(t, 3.2)) : lerp(190, 60, step(t, 5, 6.8));
    gaze(ctx, x - 16, y + 10, 170, 214, 170, during(t, 0.2, 1.3) + during(t, 4.9, 5.5));
    car(ctx, x - 50 * step(t, 5.3, 6.6), y, 0.18 * during(t, 1.8, 2.5) - 0.15 * during(t, 5.4, 6.1), BLUE, { braking: t > 1.6 && t < 5, blinkRight: t > 1.5 && t < 3.6 && blink(t), blinkLeft: t > 4.8 && blink(t) });
    const ay = lerp(560, -90, (t - 2.5) / 2.2);
    car(ctx, 244, ay, 0, "#f8fafc");
    rect(ctx, 224, ay + 2, 40, 7, "#dc2626");
    rect(ctx, 240, ay - 2, 8, 15, "#dc2626");
    const flash = Math.floor(t * 8) % 2 === 0;
    for (const side of [-1, 1]) {
      const on = (side === 1) === flash;
      ctx.fillStyle = on ? "rgba(59,130,246,.35)" : "rgba(239,68,68,.35)";
      ctx.beginPath(); ctx.arc(244 + side * 12, ay - 20, 20, 0, Math.PI * 2); ctx.fill();
      rect(ctx, 244 + side * 10 - 6, ay - 24, 12, 7, on ? "#3b82f6" : "#ef4444");
    }
  },

  railway(ctx, t) {
    rect(ctx, 170, 0, 140, S, ROAD);
    dashes(ctx, 240, 0, 240, 90);
    dashes(ctx, 240, 250, 240, S);
    rect(ctx, 0, 96, S, 80, "#9a8f7d");
    for (let i = 0; i < 16; i++) rect(ctx, 6 + i * 31, 102, 12, 68, "#6b4a2f");
    for (const y of [116, 150]) rect(ctx, 0, y, S, 6, "#d1d5db");
    rect(ctx, 243, 244, 64, 8, LINE);
    const tx = lerp(520, -760, (t - 2.3) / 2); // the train
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i ? "#1d4ed8" : "#dc2626";
      ctx.beginPath(); ctx.roundRect(tx + i * 212, 104, 204, 64, 12); ctx.fill();
      for (let k = 0; k < 5; k++) rect(ctx, tx + i * 212 + 16 + k * 37, 128, 24, 15, "#dbeafe");
    }
    const down = step(t, 1.2, 1.9) - step(t, 4.4, 5);
    const lamp = t > 1 && t < 4.6;
    for (const [i, x] of [336, 358].entries()) { ctx.fillStyle = lamp && blink(t) === (i === 0) ? "#ef4444" : "#450a0a"; ctx.beginPath(); ctx.arc(x, 236, 10, 0, Math.PI * 2); ctx.fill(); }
    rect(ctx, 320, 206, 16, 16, "#374151");
    const long = lerp(18, 92, down);
    for (let i = 0; i < 6; i++) rect(ctx, 320 - ((i + 1) * long) / 6, 210, long / 6, 8, i % 2 ? "#fff" : "#dc2626");
    const y = t < 1.8 ? lerp(470, 298, brake(t, 1.8)) : lerp(298, -80, leave(t, 5.1, 6.6));
    gaze(ctx, 275, y - 20, -75, -30, 200, during(t, 0.3, 0.8));
    gaze(ctx, 275, y - 20, 30, 75, 200, during(t, 1, 1.5));
    car(ctx, 275, y, 0, BLUE, { braking: t > 0.4 && t < 5.1 });
  },

  night(ctx, t) {
    road(ctx, 110, 370);
    dashes(ctx, 240, 0, 240, S, -t * 150);
    const high = during(t, 1.8, 3), oy = lerp(-80, 560, (t - 3) / 2.3);
    ctx.fillStyle = `rgba(4,8,28,${lerp(0.35, 0.8, step(t, 0, 0.8))})`;
    ctx.fillRect(0, 0, S, S);
    const beam = (x: number, y: number, up: 1 | -1, length: number, on: number) => {
      const light = ctx.createLinearGradient(0, y, 0, y - up * length);
      light.addColorStop(0, `rgba(254,249,195,${0.62 * on})`);
      light.addColorStop(1, "rgba(254,249,195,0)");
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.moveTo(x - 14, y); ctx.lineTo(x - 22 - length * 0.2, y - up * length); ctx.lineTo(x + 22 + length * 0.2, y - up * length); ctx.lineTo(x + 14, y);
      ctx.fill();
    };
    beam(304, 262, 1, lerp(130, 270, high), step(t, 0.7, 1));
    if (oy > -70 && oy < 540) { beam(178, oy + 38, -1, 130, 1); car(ctx, 178, oy, Math.PI, GREY); }
    car(ctx, 304, 300, 0, BLUE, { braking: t > 5.2 });
  },
} satisfies Record<string, Draw>;

export const TRAFFIC_STAGES: Record<keyof typeof TRAFFIC_SCENES, [number, string][]> = {
  speed: [[0, "רואים את התמרור"], [1.5, "מאטים עד המהירות המותרת"], [3.4, "גשם? מאטים עוד"], [5, "יש יותר זמן לעצור"]],
  being_overtaken: [[0, "רכב מאחור מתחיל לעקוף"], [1.6, "נשארים בימין ולא מאיצים"], [3.6, "משאירים לו מקום לחזור"]],
  overtaking: [[0, "קו מקווקו ורואים רחוק"], [1.4, "מראה, איתות ושטח מת"], [2.9, "עוקפים משמאל"], [4.7, "רואים אותו במראה? חוזרים"]],
  give_way_road: [[0, "מכשול בצד שלנו: מאטים"], [1.6, "נותנים זכות לרכב ממול"], [3.4, "פנוי? עוקפים וחוזרים לימין"]],
  curb_marks: [[0, "אדום-לבן: אסור לעצור"], [1.9, "כחול-לבן: חניה בתשלום"], [3.8, "בלי צבע: מותר, אם אין איסור"], [5.7, "אדום-צהוב: תחנת אוטובוס"]],
  highway: [[0, "נוסעים בנתיב הימני"], [1.8, "שומרים מרחק גדול יותר"], [3.6, "תנועות הגה קטנות"], [5.2, "מסתכלים רחוק קדימה"]],
  sudden_danger: [[0, "משהו קופץ לכביש"], [1.2, "בולמים חזק, הגה ישר"], [3, "עצרנו: בודקים שהכול פנוי"]],
  shoulder: [[0, "מאותתים ימינה ומאטים"], [1.5, "יורדים לשול ועוצרים"], [3.2, "לפני חזרה: איתות ומבט"], [4.9, "פנוי? מאיצים ומשתלבים"]],
  shoulder_emergency: [[0, "הגלגלים ירדו לשול"], [1.6, "לא בולמים חזק, הגה יציב"], [3.2, "מאטים בהדרגה"], [4.9, "חוזרים לכביש בעדינות"]],
  mountain: [[0, "מאטים לפני הסיבוב"], [1.8, "נשארים בימין, לא חותכים"], [3.9, "יוצאים ומאיצים בעדינות"]],
  skid: [[0, "כביש רטוב: מאטים מראש"], [1.6, "הרכב מחליק"], [2.8, "עוזבים גז, לא בולמים חזק"], [4.2, "מבט והגה לכיוון הדרך"]],
  emergency_vehicle: [[0, "סירנה? בודקים מאיפה"], [1.6, "מאותתים ונצמדים לימין"], [3.2, "עוצרים ונותנים לעבור"], [4.9, "בודקים וחוזרים לנסוע"]],
  railway: [[0, "מאטים, מסתכלים ומקשיבים"], [1.7, "מחסום יורד: עוצרים לפני הקו"], [4.6, "המחסום עלה ויש מקום? חוצים"]],
  night: [[0, "מדליקים אור נמוך"], [1.7, "דרך חשוכה: אור גבוה"], [2.9, "רכב ממול? חוזרים לנמוך"], [5.2, "ונוסעים לאט יותר"]],
};
