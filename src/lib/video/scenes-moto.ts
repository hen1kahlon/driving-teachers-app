// Animations for the student card of a motorcycle. Stage A has its own drawings. On the road most situations are
// the same as in a car, so the car's animation is drawn with a motorcycle in it (SAME_ROAD).
import type { SKRSContext2D } from "@napi-rs/canvas";
import { bars, bikeSide, cone, motorcycle, sideGround, stander } from "./bike-kit";
import { blink, box, brake, clamp, dashes, disc, during, focus, gaze, GREY, car, leave, lerp, LINE, RED, road, ROAD, route, S, step, thickRoad, write } from "./scene-kit";
import type { MotoId, SceneId } from "./visuals";

type Draw = (ctx: SKRSContext2D, t: number) => void;
type Same = { as: Exclude<SceneId, MotoId>; own?: string; dx?: number };

/** `own` is the colour of our car in that animation, and `dx` moves the motorcycle to the right: it is narrower than a car. */
export const SAME_ROAD = {
  m_keep_right: { as: "keep_right" }, m_lane_change: { as: "lane_change" }, m_stop_side: { as: "stop_side", dx: 14 }, m_junction_approach: { as: "junction_approach" },
  m_turn_right: { as: "turn_right" }, m_turn_left: { as: "turn_left" }, m_u_turn: { as: "u_turn" },
  m_speed: { as: "speed" }, m_distance: { as: "distance" }, m_being_overtaken: { as: "being_overtaken" }, m_overtaking: { as: "overtaking" }, m_give_way_road: { as: "give_way_road" },
  m_intersection: { as: "intersection", own: RED }, m_priority_signs: { as: "priority_signs" }, m_traffic_light: { as: "traffic_light" }, m_crosswalk: { as: "crosswalk" },
  m_highway: { as: "highway" }, m_sudden_danger: { as: "sudden_danger" }, m_shoulder: { as: "shoulder" }, m_mountain: { as: "mountain" },
  m_emergency_vehicle: { as: "emergency_vehicle" }, m_railway: { as: "railway" }, m_night: { as: "night" },
} as const satisfies Partial<Record<MotoId, Same>> as Record<"m_keep_right" | "m_lane_change" | "m_stop_side" | "m_junction_approach" | "m_turn_right" | "m_turn_left" | "m_u_turn" | "m_speed" | "m_distance" | "m_being_overtaken" | "m_overtaking" | "m_give_way_road" | "m_intersection" | "m_priority_signs" | "m_traffic_light" | "m_crosswalk" | "m_highway" | "m_sudden_danger" | "m_shoulder" | "m_mountain" | "m_emergency_vehicle" | "m_railway" | "m_night", Same>;

/** The practice yard. */
function yard(ctx: SKRSContext2D) {
  box(ctx, 0, 0, S, S, 0, "#6b7280");
  box(ctx, 0, 0, S, S, 0, "rgba(75,85,99,.5)");
}
function trail(ctx: SKRSContext2D, along: (p: number) => { x: number; y: number }, color = "rgba(255,255,255,.55)") {
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 12]);
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) { const m = along(i / 120); if (i) ctx.lineTo(m.x, m.y); else ctx.moveTo(m.x, m.y); }
  ctx.stroke();
  ctx.setLineDash([]);
}
/** A small sign at the top that shows how far a lever is pulled. */
function level(ctx: SKRSContext2D, x: number, name: string, v: number, color: string) {
  box(ctx, x - 62, 18, 124, 62, 14, "rgba(17,24,39,.85)");
  write(ctx, name, x, 38, 21);
  box(ctx, x - 48, 58, 96, 11, 5, "#475569");
  if (v > 0.03) box(ctx, x - 48, 58, 96 * clamp(v), 11, 5, color);
}
/** An arrow in the air, for a movement that has to be seen. */
function push(ctx: SKRSContext2D, x: number, y: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = "#dc2626";
  ctx.beginPath();
  ctx.moveTo(-34, -7); ctx.lineTo(8, -7); ctx.lineTo(8, -20); ctx.lineTo(36, 0); ctx.lineTo(8, 20); ctx.lineTo(8, 7); ctx.lineTo(-34, 7);
  ctx.fill();
  ctx.restore();
}

const SLOW = route([[130, 520], [130, 380], [130, 240], [150, 150], [230, 100], [310, 130], [345, 210], [345, 330], [345, 520]]);
const BENDS = route([[120, 520], [120, 400], [170, 310], [270, 260], [340, 190], [320, 90], [240, 20], [200, -80]]);
const RIGHT_STOP = route([[120, 470], [120, 360], [140, 280], [200, 226], [255, 214]]);
const LEFT_STOP = route([[255, 214], [330, 204], [372, 160], [380, 90], [380, 60]]);
const DODGE = route([[240, 520], [240, 380], [236, 320], [186, 240], [186, 170], [232, 90], [240, 20], [240, -80]]);
const slalom = (p: number) => { const y = lerp(470, -60, p), a = (Math.PI * (y - 50)) / 80; return { x: 240 + 52 * Math.cos(a), y, side: Math.cos(a), rot: Math.atan2((52 * Math.PI * Math.sin(a)) / 80, 1) }; };
const eight = (p: number) => {
  const a = p * Math.PI * 2 + Math.PI, dx = 220 * Math.cos(2 * a), dy = 135 * Math.cos(a);
  return { x: 240 + 110 * Math.sin(2 * a), y: 208 + 135 * Math.sin(a), rot: Math.atan2(dx, -dy), lean: Math.max(-1, Math.min(1, Math.sin(a) * 3)) };
};

export const MOTO_SCENES = {
  m_protection(ctx, t) {
    if (t >= 3.6 && t < 5.2) return bars(ctx, t, { gear: "N", engine: t < 4.4, kill: t >= 4.4, focus: ["kill"] });
    sideGround(ctx);
    bikeSide(ctx, 232, 380, { rider: true, pillion: t >= 5.2 && t < 7 ? step(t, 5.2, 5.7) : 0, load: t >= 7 });
    if (t < 1.8) focus(ctx, t, 254, 90, 80, 78);
    else if (t < 3.6) focus(ctx, t, 236, 210, 118, 172);
    else if (t < 7) { focus(ctx, t, 180, 98, 74, 74); focus(ctx, t, 190, 292, 62, 50); }
    else focus(ctx, t, 120, 186, 90, 80);
  },
  m_dashboard: (ctx, t) => bars(ctx, t, { gear: t < 1.7 ? "2" : t < 3.4 ? "N" : "3", speed: t < 1.7 ? lerp(0, 40, step(t, 0.2, 1.3)) : t < 3.4 ? 0 : 40, engine: true, warn: t >= 3.4 && t < 5.2, signal: t >= 5.2, high: t >= 5.2, focus: [t < 1.7 ? "gauge" : t < 3.4 ? "gear" : "lamps"] }),
  m_check(ctx, t) {
    sideGround(ctx);
    bikeSide(ctx, 232, 380, { stand: "side", lights: t >= 4.8 && t < 6.4 });
    if (t < 1.6) for (const x of [130, 340]) focus(ctx, t, x, 329, 112, 112);
    else if (t < 3.2) for (const x of [130, 340]) focus(ctx, t, x, 329, 46, 46);
    else if (t < 4.8) focus(ctx, t, 168, 316, 124, 44); // chain
    else if (t < 6.4) { focus(ctx, t, 325, 221, 54, 54); focus(ctx, t, 104, 226, 50, 44); }
    else { focus(ctx, t, 303, 157, 48, 54); focus(ctx, t, 234, 296, 110, 90); }
  },
  m_sit(ctx, t) {
    sideGround(ctx);
    bikeSide(ctx, 232, 380, { rider: true, back: lerp(16, 0, step(t, 0.3, 1.4)) });
    if (t >= 1.8 && t < 3.6) focus(ctx, t, 258, 236, 76, 66);
    if (t >= 3.6 && t < 5.4) focus(ctx, t, 262, 158, 104, 96);
    if (t >= 5.4) { ctx.save(); ctx.translate(276, 88); ctx.rotate(Math.PI / 2); gaze(ctx, 0, 0, -10, 12, 210, 1); ctx.restore(); }
  },
  m_stand(ctx, t) {
    sideGround(ctx);
    const up = t < 3.6 ? 1 - step(t, 1.9, 2.8) : step(t, 5.2, 6.2);
    const x = 250 + (t < 3.6 ? 16 * step(t, 1.9, 2.8) : 16 * (1 - up));
    stander(ctx, x - 20, 372, [x + 48, 186], t >= 3.6 && t < 6.4 ? -2 : 0);
    bikeSide(ctx, x, 380, { stand: t > 2.9 && t < 3.6 ? undefined : "center", lift: 9 * up });
    if (t < 1.8) focus(ctx, t, x + 52, 184, 70, 60);
    else if (t < 3.6) push(ctx, 400, 120, 0);
    else if (t < 5.2) focus(ctx, t, x - 26, 352, 84, 70);
    else if (t < 6.4) push(ctx, 90, 130, Math.PI * 1.25);
  },
  m_start: (ctx, t) => bars(ctx, t, { gear: "N", key: t > 0.6, kill: t < 2.4, clutch: step(t, 3.6, 4.1), brake: step(t, 3.6, 4.1), engine: t > 5.9, warn: t > 0.6 && t < 5.9, focus: t < 1.8 ? ["gear"] : t < 3.5 ? ["kill"] : t < 5.2 ? ["clutch", "brake"] : ["start"] }),
  m_first_gear(ctx, t) {
    const out = step(t, 2.2, 4), stop = step(t, 6, 6.5);
    bars(ctx, t, { engine: true, gear: t < 1.1 ? "N" : "1", shift: t > 0.8 && t < 1.7 ? "down" : undefined, clutch: Math.max(1 - out, stop), gas: 0.35 * step(t, 2.4, 3.6) * (1 - step(t, 4.6, 5.2)), brake: 0.7 * step(t, 5.9, 6.6), rear: 0.7 * step(t, 5.9, 6.6), speed: 14 * step(t, 2.8, 4.2) * (1 - 0.45 * step(t, 4.7, 5.8)) * (1 - step(t, 6, 7.4)), focus: t < 2 ? ["clutch", "shift"] : t < 4.4 ? ["clutch", "gas"] : t < 5.8 ? ["gas"] : ["clutch", "brake", "rear"] });
  },
  m_park(ctx, t) {
    if (t < 1.7) return bars(ctx, t, { gear: "N", engine: t < 0.9, kill: t >= 0.9, key: t < 1.2, focus: ["kill"] });
    const up = t >= 5, deg = up ? (t < 6.8 ? 11 : -11) : 0;
    sideGround(ctx, 350, deg);
    bikeSide(ctx, 240, 358, { stand: t > 2.2 ? "side" : undefined, degrees: deg, scale: 1.4 });
    if (t < 3.4) focus(ctx, t, 218, 324, 74, 84);
    else if (t < 5) focus(ctx, t, 300, 182, 90, 66);
    else { box(ctx, 176, 22, 128, 52, 14, "#111827"); write(ctx, "הילוך 1", 240, 50, 30); }
  },
  m_clutch(ctx, t) {
    yard(ctx);
    for (const side of [-30, 30]) trail(ctx, (p) => { const m = SLOW(p); return { x: m.x + side * Math.cos(m.rot), y: m.y + side * Math.sin(m.rot) }; }, "#fde047");
    const p = clamp(t / 7.6), c = SLOW(lerp(0.09, 0.93, p));
    const turn = during(t, 2.6, 5.4);
    if (turn > 0) { ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); gaze(ctx, 0, -6, 12, 58, 170, turn); ctx.restore(); }
    motorcycle(ctx, c.x, c.y, c.rot, { lean: 0.5 * turn, braking: t > 2.2 });
    level(ctx, 400, "מצמד", 0.5 + 0.12 * Math.sin(t * 4), "#fbbf24");
    level(ctx, 262, "גז", 0.3, "#22c55e");
    if (t >= 2) level(ctx, 124, "בלם אחורי", 0.25, "#ef4444");
  },
  m_target_stop(ctx, t) {
    road(ctx, 150, 330);
    box(ctx, 168, 156, 144, 9, 0, "#fde047");
    const y = lerp(410, 202, step(t, 0.4, 4) * 0.4 + brake(t - 0.4, 3.6) * 0.6);
    gaze(ctx, 240, y - 20, -14, 14, 190, during(t, 0.2, 1.5));
    motorcycle(ctx, 240, y, 0, { braking: t > 1.6, foot: t > 4 });
  },
  m_turns(ctx, t) {
    thickRoad(ctx, BENDS, 100);
    const p = 0.06 + 0.84 * (t < 1.6 ? 0.2 * brake(t, 1.6) : 0.2 + 0.8 * clamp((t - 1.6) / 5.4) ** 1.1);
    const c = BENDS(p), a = BENDS(Math.min(1, p + 0.03)), b = BENDS(Math.max(0, p - 0.03));
    const bend = clamp(Math.abs((a.rot - b.rot) * 2.4)) * Math.sign(a.rot - b.rot);
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); gaze(ctx, bend * 6, -6, bend * 26 - 15, bend * 26 + 15, 160, during(t, 1.5, 6.7)); ctx.restore();
    motorcycle(ctx, c.x, c.y, c.rot, { lean: bend, braking: t < 1.6 });
  },
  m_stop_in_turn(ctx, t) {
    yard(ctx);
    trail(ctx, RIGHT_STOP); trail(ctx, LEFT_STOP);
    box(ctx, 272, 172, 8, 84, 0, "#fde047");
    box(ctx, 338, 28, 84, 8, 0, "#fde047");
    const first = t < 4.2, c = first ? RIGHT_STOP(brake(t, 2.8)) : LEFT_STOP(step(t, 4.2, 6.4));
    motorcycle(ctx, c.x, c.y, !first && t > 6.2 ? 0 : c.rot, { lean: first ? 0.8 * during(t, 0.7, 1.4) : -0.8 * during(t, 4.6, 5.4), braking: (t > 0.8 && t < 4.2) || t > 5.4, foot: (t > 2.8 && t < 4.2) || t > 6.4 });
  },
  m_swerve(ctx, t) {
    if (t < 4.4) {
      yard(ctx);
      for (const x of [214, 240, 266]) cone(ctx, x, 205);
      const p = lerp(0.06, 0.9, clamp(t / 4.3)), c = DODGE(p);
      gaze(ctx, c.x, c.y - 8, -32, -8, 190, during(t, 0.8, 1.9));
      motorcycle(ctx, c.x, c.y, c.rot, { lean: clamp(Math.abs(c.rot) * 1.6) * Math.sign(c.rot) });
      return;
    }
    road(ctx, 130, 350);
    dashes(ctx, 240, 0, 240, S, -(t - 4.4) * 130);
    gaze(ctx, 296, 232, -12, 12, 200, 1);
    motorcycle(ctx, 296, 250, 0, { oneHand: t > 5 && t < 6.9 });
  },
  m_slalom(ctx, t) {
    yard(ctx);
    trail(ctx, slalom);
    for (let i = 0; i < 5; i++) cone(ctx, 240, 50 + i * 80);
    const c = slalom(lerp(0.04, 0.96, t / 6.8));
    gaze(ctx, c.x, c.y - 6, -24, 24, 170, during(t, 0.2, 2));
    motorcycle(ctx, c.x, c.y, c.rot * 0.62, { lean: -0.8 * c.side });
  },
  m_eight(ctx, t) {
    yard(ctx);
    trail(ctx, eight);
    for (const y of [122, 294]) cone(ctx, 240, y);
    const c = eight(clamp(t / 7.6)), look = c.lean * 38;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); gaze(ctx, 0, -6, look - 20, look + 20, 130, during(t, 0.2, 5)); ctx.restore();
    motorcycle(ctx, c.x, c.y, c.rot, { lean: 0.7 * c.lean });
  },
  m_pillion(ctx, t) {
    sideGround(ctx);
    const on = t < 5 ? step(t, 2.2, 3.4) : 1 - step(t, 6.9, 8);
    bikeSide(ctx, 232, 380, { rider: true, feetDown: true, pillion: on, braking: true, engine: true });
    if (t < 2) { focus(ctx, t, 246, 366, 66, 46); focus(ctx, t, 284, 184, 60, 54); }
    if (t >= 3.6 && t < 5.4) { focus(ctx, t, 208, 184, 84, 64); focus(ctx, t, 190, 292, 62, 50); }
  },
  m_slopes(ctx, t) {
    const down = t < 4, at = down ? clamp((t - 1.9) / 2.1) : clamp((t - 6) / 2.4) ** 1.3;
    const deg = down ? -12 : 14, place = lerp(-70, 80, at), rad = (deg * Math.PI) / 180;
    sideGround(ctx, 338, deg);
    bikeSide(ctx, 240 + place * Math.cos(rad) + 8 * Math.sin(rad), 346 - place * Math.sin(rad), { rider: true, feetDown: at < 0.05, degrees: deg, scale: 1.2, roll: place, engine: true, braking: down || t < 6.6 });
    level(ctx, 400, "מצמד", down ? 1 - step(t, 2, 3.4) : 1 - 0.5 * step(t, 4.6, 5.4) - 0.5 * step(t, 6.2, 7.6), "#fbbf24");
    level(ctx, 262, "גז", down ? 0 : 0.5 * step(t, 5, 5.8), "#22c55e");
    level(ctx, 124, "בלם", down ? lerp(0.9, 0.35, step(t, 1.8, 2.4)) : 0.9 * (1 - step(t, 6, 6.7)), "#ef4444");
  },
  m_gears_stop(ctx, t) {
    const gear = t < 2 ? 4 : t < 3 ? 3 : t < 4 ? 2 : 1, change = t >= 1.8 && t < 4.3 && (t - 1.8) % 1 < 0.45;
    bars(ctx, t, { engine: true, gear: String(gear), shift: change ? "down" : undefined, clutch: change ? 1 : t > 5.2 ? step(t, 5.2, 5.6) : 0, brake: 0.7 * step(t, 0.7, 1.1), rear: 0.6 * step(t, 0.7, 1.1), speed: t < 5.4 ? lerp(60, 14, clamp((t - 0.6) / 4.8)) : lerp(14, 0, step(t, 5.4, 6.4)), focus: t < 1.8 ? ["brake", "rear"] : t < 4.4 ? ["clutch", "shift"] : t < 6.4 ? ["clutch"] : ["gear"] });
  },
  // There is no mirror in the middle, and the mirrors leave more hidden places: a look over the shoulder closes the round.
  m_looking(ctx, t) {
    road(ctx, 110, 370);
    dashes(ctx, 240, 0, 240, S, -t * 200);
    gaze(ctx, 300, 200, -13, 13, 230, during(t, 0.2, 1.4) + during(t, 6.1, 7.1));
    gaze(ctx, 282, 212, 186, 214, 190, during(t, 1.6, 2.7));
    gaze(ctx, 318, 212, 146, 174, 190, during(t, 2.9, 4));
    gaze(ctx, 292, 230, 222, 284, 150, during(t, 4.2, 5.9), "248,113,113");
    motorcycle(ctx, 300, 230, 0);
  },
  m_skid(ctx, t) {
    const run = t * 190;
    road(ctx, 110, 370);
    dashes(ctx, 240, 0, 240, S, -run);
    const spot = (at: number) => 250 - (at - t) * 190; // reaches the motorcycle at that second
    if (spot(2.9) > -60 && spot(2.9) < 520) { ctx.fillStyle = "rgba(15,23,42,.8)"; ctx.beginPath(); ctx.ellipse(304, spot(2.9), 34, 24, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "rgba(168,85,247,.35)"; ctx.beginPath(); ctx.ellipse(300, spot(2.9) - 4, 18, 11, 0.3, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = LINE;
    for (let i = 0; i < 9; i++) ctx.fillRect(128 + i * 26, spot(5.3) - 30, 15, 60);
    const aside = 58 * (step(t, 1.8, 2.6) - step(t, 3.2, 4));
    gaze(ctx, 300 - aside, 230, -14, 14, 230, during(t, 0.2, 1.6));
    motorcycle(ctx, 304 - aside, 250, -0.14 * during(t, 1.8, 2.4) + 0.14 * during(t, 3.2, 3.8), { braking: t < 1.6 });
    ctx.strokeStyle = "rgba(219,234,254,.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 70; i++) { const x = (i * 97) % 500, y = ((i * 53 + t * 700) % 520) - 30; ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 22); }
    ctx.stroke();
  },
} satisfies Partial<Record<MotoId, Draw>>;

/** The words of the motorcycle's own animations, and of the shared ones where a rider does something else. */
export const MOTO_STAGES: Partial<Record<MotoId, [number, string][]>> = {
  m_protection: [[0, "קסדה מתאימה וסגורה"], [1.8, "מעיל, כפפות ונעל סגורה"], [3.6, "מתג חירום מכבה מנוע"], [5.2, "נוסע: קסדה ורגליים ברגליות"], [7, "מטען קשור חזק ולא זז"]],
  m_dashboard: [[0, "מד מהירות"], [1.7, "איזה הילוך משולב"], [3.4, "נורה אדומה: עוצרים ובודקים"], [5.2, "איתות ואור גבוה"]],
  m_check: [[0, "צמיגים: אוויר ומצב"], [1.6, "בלמים"], [3.2, "שרשרת"], [4.8, "כל האורות"], [6.4, "מראות, ואין נזילה"]],
  m_sit: [[0, "יושבים קרוב, גב זקוף"], [1.8, "ברכיים צמודות למכל"], [3.6, "מרפקים כפופים, אחיזה רכה"], [5.4, "מבט רחוק קדימה"]],
  m_stand: [[0, "אוחזים היטב בכידון"], [1.8, "הורדה: דוחפים קדימה"], [3.6, "העלאה: דורכים על הרגלית"], [5.2, "דורכים ומושכים לאחור"], [6.4, "עומד יציב? משחררים"]],
  m_start: [[0, "מפתח פתוח, הילוך סרק (N)"], [1.8, "מתג החירום במצב עבודה"], [3.5, "לוחצים מצמד ובלם"], [5.2, "לוחצים על ההתנעה"]],
  m_first_gear: [[0, "מצמד לחוץ, הילוך ראשון"], [2, "מצמד לאט ומעט גז"], [4.4, "סוגרים גז: מאטים"], [5.8, "מצמד ושני הבלמים"], [7.5, "עצרנו, רגל על הקרקע"]],
  m_park: [[0, "מכבים מנוע"], [1.7, "פותחים רגלית עד הסוף"], [3.4, "נועלים את הכידון"], [5, "בעלייה: בהילוך ראשון"], [6.8, "גם בירידה: בהילוך ראשון"]],
  m_clutch: [[0, "מצמד חצי לחוץ, גז קבוע"], [2, "בלם אחורי בעדינות"], [3.6, "בפנייה: מבט ליציאה"], [5.6, "נשארים בתוך המסלול"]],
  m_target_stop: [[0, "בוחרים נקודת עצירה"], [1.6, "שני הבלמים, בהדרגה"], [3.8, "עוצרים בקו, רגל לקרקע"]],
  m_turns: [[0, "מאטים לפני הפנייה"], [1.6, "מבט אל היציאה"], [3.2, "מטים ושומרים גז קבוע"], [5.2, "מתיישרים ומאיצים"]],
  m_stop_in_turn: [[0, "פנייה ימינה: מאטים"], [1.5, "מיישרים, ואז עוצרים"], [2.9, "רגל על הקרקע"], [4.2, "ואותו דבר שמאלה"]],
  m_swerve: [[0, "מכשול: מביטים למקום הפנוי"], [2, "עוקפים בלי לבלום בהטיה"], [4.4, "יד אחת: ישר ולאט"], [6.6, "וחוזרים לשתי ידיים"]],
  m_slalom: [[0, "מבט קדימה, לא על הקונוס"], [2.2, "מטים מצד לצד בקצב"], [4.6, "גז קבוע, בלי בלם קדמי"]],
  m_eight: [[0, "מהירות קבועה ונמוכה"], [2.6, "הראש פונה לאן שנוסעים"], [5.2, "מצמד ובלם אחורי בעדינות"]],
  m_pillion: [[0, "רגליים בקרקע, בלם לחוץ"], [2, "אישרנו? הנוסע עולה"], [3.6, "אוחז, ורגליים ברגליות"], [5.4, "לירידה: עוצרים לגמרי"], [6.8, "מאשרים, והנוסע יורד"]],
  m_slopes: [[0, "ירידה: הבלם מחזיק"], [1.8, "מרפים, והבלם שולט"], [4, "עלייה: הבלם מחזיק"], [5, "מעט גז, מצמד עד שמושך"], [6.2, "משחררים בלם ועולים"]],
  m_gears_stop: [[0, "סוגרים גז ובולמים"], [1.8, "מורידים הילוך אחר הילוך"], [4.4, "לפני העצירה: מצמד לחוץ"], [6.4, "עצרנו בהילוך ראשון"]],
  m_looking: [[0, "מסתכלים רחוק קדימה"], [1.5, "מראה שמאלית"], [2.8, "מראה ימנית"], [4.1, "מבט מעל הכתף"], [6, "ושוב קדימה"]],
  m_skid: [[0, "כביש רטוב: מאטים מראש"], [1.7, "כתם שמן? עוקפים אותו"], [4, "על צבע: ישר ובלי לבלום"], [5.8, "כל פעולה בעדינות"]],
  m_highway: [[0, "נוסעים בנתיב הימני"], [1.8, "שומרים מרחק גדול יותר"], [3.6, "רוח? אחיזה יציבה ורכה"], [5.2, "מסתכלים רחוק קדימה"]],
  m_sudden_danger: [[0, "משהו קופץ לכביש"], [1.2, "שני הבלמים, והאופנוע ישר"], [3, "עצרנו: בודקים שהכול פנוי"]],
  m_shoulder: [[0, "מאותתים ימינה ומאטים"], [1.5, "יורדים לאט: חצץ מחליק"], [3.2, "לפני חזרה: איתות ומבט"], [4.9, "פנוי? מאיצים ומשתלבים"]],
  m_railway: [[0, "מאטים, מסתכלים ומקשיבים"], [1.7, "מחסום יורד: עוצרים לפני הקו"], [4.6, "עלה ויש מקום? חוצים ישר"]],
};
