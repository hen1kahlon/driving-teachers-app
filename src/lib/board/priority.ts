// Who goes first in a junction of the drawing board. No screen and no network here.
//
// From regulations 64 and 93 of the Traffic Regulations, 1961:
// - 64(a)(1): where no sign or light decides, give way to vehicles that come from the right.
// - 64(a)(2): who turns left, or makes a U turn, also gives way to vehicles that come from the opposite side.
// - 64(c), 64(d): a give way sign or a stop sign: give way to the other road. At a stop sign, stop first.
// - 64(g), a roundabout with sign 303: give way to who is already in the circle.
// - 93: give way to an emergency vehicle with lights and siren. The one on the board always has its lights on.
// - 42: a right turn is from the right side of the road.
// - 43: a left turn starts at the left side of a one-way road, or near the middle of a two-way road. It ends at the
//   left side of a one-way road, or at the right side of a two-way road. Unless the road is marked otherwise: in the
//   junction "two_left" the marks allow a left turn from both lanes, and each one stays in its lane.
// In a roundabout of two lanes no regulation says which lane to take. The board teaches the right way to drive, as Hen
// decided: right and straight from the right lane, left and a U turn from the left lane.
// What the regulations do not decide is said to the teacher, and the board does not choose instead of them.
import { draw, EDGES, isAgainst, isOneWay, isRound, isSign, kindOf, nameOf, placeAt, reach, routesOf, SELF, short, shown, STOP_LINES, wayOf, type Board, type Color, type Item, type Mover, type Place, type Plan, type Route } from "./board";

const MIDDLE = { x: 300, y: 375 }, RING = 175, CLOSE = 46;
/** The roundabout of two lanes: how far the lanes of the road are from its middle, and the lanes of the circle from its centre. */
const TWO = { zone: 198, right: 81, left: 27, outer: 168, inner: 114 };
export const hasPriority = (place: Place) => !!STOP_LINES[place] && place !== "crosswalk";
const isVehicle = (i: Item) => kindOf(i.what) === "drives" && i.what !== "person";

type Point = [number, number];
type Way = {
  id: number; item: Item; name: string; route: Route; unit: number;
  /** The way it comes in, and what it does: 0 straight, 1 right, 2 left or a U turn. */
  way: number; turn: 0 | 1 | 2;
  /** The way it goes out, and where it comes in and goes out: as if it comes from below, and the middle is 300 and 375. */
  out: number; start: number; end: number;
  /** How far it goes until its front is at the line, and the part of its route that is in the junction. */
  line: number; from: number; to: number;
};

const inZone = (place: Place, [x, y]: Point) => {
  if (isRound(place)) return Math.hypot(x - MIDDLE.x, y - MIDDLE.y) < (place === "ring_two" ? TWO.zone : RING);
  const { x: ex, y: ey } = EDGES[place];
  return x > ex[0] && x < ex[1] && !!ey && y > ey[0] && y < ey[1];
};

const COMES_FROM: Record<number, string> = { 0: "מלמטה", 90: "משמאל", 180: "מלמעלה", 270: "מימין" };

/** Every vehicle with an arrow that goes into the junction. */
function waysOf(b: Board): Way[] {
  const ways: Way[] = [];
  for (const route of routesOf(b)) {
    const item = b.items.find((i) => i.id === route.id)!, p = route.points, unit = route.length / (p.length - 1);
    if (!isVehicle(item) || route.back) continue;
    const from = p.findIndex((q) => inZone(b.place, q));
    if (from < 0) continue;
    let to = from;
    while (to < p.length - 1 && inZone(b.place, p[to + 1])) to++;
    const angle = (i: number) => placeAt(route, item, i * unit).angle;
    const way = wayOf(from === 0 ? item.angle : angle(from)), bend = short(angle(Math.min(p.length - 1, to + 3)) - way);
    const upright = way % 180 === 0, sign = way === 0 || way === 270 ? -1 : 1, last = turnBy(p[Math.min(p.length - 1, to + 3)], -way), at = STOP_LINES[b.place]![way], before = reach(item.what) * item.size + 4;
    let line = from === 0 ? -9 : Math.max(0, from * unit - before); // it already stands in the junction
    for (let i = 0; i <= from && from > 0; i++) {
      const left = (at - (upright ? p[i][1] : p[i][0])) * sign;
      if (left <= before + unit) { line = Math.max(0, i * unit + left - before); break; }
    }
    ways.push({ id: item.id, item, name: nameOf(item.what), route, unit, way, turn: Math.abs(bend) < 40 ? 0 : bend > 0 && bend < 140 ? 1 : 2, out: wayOf(way + bend), start: turnBy(p[from], -way)[0], end: last[1], line, from, to });
  }
  for (const w of ways) if (ways.some((o) => o !== w && o.item.what === w.item.what)) w.name = `${nameOf(w.item.what)} ${COMES_FROM[w.way]}`;
  return ways;
}

/** Until where `a` has to go so that `b` can pass, or null when they never meet. */
function meets(a: Way, b: Way, ring: boolean): number | null {
  const part = (w: Way, short_: boolean) => {
    const more = Math.ceil(45 / w.unit);
    return w.route.points.slice(w.from, (short_ ? Math.min(w.to, w.from + 2 * more) : Math.min(w.route.points.length - 1, w.to + more)) + 1);
  };
  const other = part(b, ring); // in the circle, only the place where the other one comes in counts
  let last = -1;
  part(a, false).forEach((p, i) => { if (other.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < CLOSE)) last = i; });
  return last < 0 ? null : (a.from + last) * a.unit + reach(a.item.what) * a.item.size;
}

const inLeft = (w: Way) => w.start < MIDDLE.x + (TWO.left + TWO.right) / 2;
/** In two lanes: who comes in waits for both lanes of the circle, and for one who crosses its lane on the way out. */
function meetsInTwo(a: Way, b: Way): number | null {
  const more = Math.ceil(45 / b.unit), p = b.route.points, all = p.slice(b.from, Math.min(p.length, b.to + more)), entry = all.slice(0, 2 * more);
  const near = (list: Point[], [x, y]: Point, d: number) => list.some((q) => Math.hypot(x - q[0], y - q[1]) < d);
  let last = -1;
  a.route.points.slice(a.from, a.to + Math.ceil(45 / a.unit)).forEach((q, i) => { if (near(entry, q, 60) || (inLeft(a) !== inLeft(b) && near(all, q, CLOSE))) last = i; });
  return last < 0 ? null : (a.from + last) * a.unit + reach(a.item.what) * a.item.size;
}

type Verdict = { first: Way; second: Way; why: string } | { unclear: string } | null;

function decide(b: Board, a: Way, c: Way): Verdict {
  const before = (first: Way, second: Way, why: string) => ({ first, second, why });
  const lightOf = (w: Way) => b.items.find((i) => i.what === "light" && i.state !== 5 && wayOf(i.angle) === w.way); // yellow that blinks: as if there is no light
  const [la, lc] = [lightOf(a), lightOf(c)], fixed = (l?: Item) => !!l && l.state < SELF.light;
  if ([la, lc].some((l) => fixed(l) && l!.state !== 2 && l!.state !== 4 && l!.state !== 3)) return null; // it stays on red
  if ((a.item.what === "emergency") !== (c.item.what === "emergency")) {
    const [first, second] = a.item.what === "emergency" ? [a, c] : [c, a];
    return before(first, second, "רכב ביטחון עם אורות וסירנה");
  }
  if ((c.way - a.way + 360) % 360 === 180) {
    if (a.turn === 2 && c.turn === 2) return { unclear: `${a.name} ו${c.name} פונים שמאלה זה מול זה, והחצים שלהם נחתכים. כדאי לצייר אותם כך שכל אחד עובר לפני השני.` };
    if (a.turn === 2) return before(c, a, `${a.name} פונה שמאלה, ונותן זכות קדימה למי שבא ממול`);
    if (c.turn === 2) return before(a, c, `${c.name} פונה שמאלה, ונותן זכות קדימה למי שבא ממול`);
    return { unclear: `החצים של ${a.name} ושל ${c.name} עוברים זה על זה. כדאי לצייר כל אחד בנתיב שלו.` };
  }
  if (la && lc) return fixed(la) || fixed(lc) ? { unclear: `ל${a.name} ול${c.name} יש רמזור ירוק יחד, וזה לא קורה בצומת אמיתי. כדאי לבחור "מתחלף לבד".` } : null;
  if (la || lc) return { unclear: `יש רמזור רק לאחד מהכבישים. כדאי להוסיף רמזור גם ל${la ? c.name : a.name}, או להוריד אותו.` };
  const signs = (w: Way) => b.items.filter((i) => isSign(i.what) && wayOf(i.angle) === w.way).map((i) => i.what);
  const rank = (w: Way) => (signs(w).some((s) => s === "sign_301" || s === "sign_302") ? 0 : signs(w).includes("sign_309") ? 2 : 1);
  const [ra, rc] = [rank(a), rank(c)];
  if (ra !== rc) {
    const [first, second] = ra > rc ? [a, c] : [c, a];
    if (rank(second) > 0) return before(first, second, `ל${first.name} יש תמרור "לך זכות קדימה"`);
    return before(first, second, `ל${second.name} יש תמרור "${signs(second).includes("sign_302") ? "עצור" : "תן זכות קדימה"}"`);
  }
  if (ra !== 1) return { unclear: `ל${a.name} ול${c.name} יש תמרור זהה, אף שהם באים מכבישים חוצים. צריך להחליט לאיזה כביש יש זכות קדימה.` };
  return (c.way - a.way + 360) % 360 === 270 ? before(c, a, "בא מימין") : before(a, c, "בא מימין");
}

export type Order = {
  /** Why one goes before the other, in words. */
  reasons: string[];
  /** What the regulations do not decide, or what has to be fixed. Then nobody drives. */
  unclear: string[];
  /** Things worth knowing that do not stop the example. */
  notes: string[];
  /** The rule of the turn of one vehicle, or what is wrong with it. */
  teach: (id: number) => string[];
  /** How far a vehicle may go now, until its line. */
  gate: (m: Mover, all: Mover[], second: number, plan: Plan) => number;
  /** How many vehicles go into the junction. */
  count: number;
};

export function orderOf(b: Board): Order {
  const ways = hasPriority(b.place) ? waysOf(b) : [], ring = isRound(b.place), two = b.place === "ring_two";
  const byId = new Map(ways.map((w) => [w.id, w])), reasons: string[] = [], unclear: string[] = [], notes: string[] = [];
  const clear = new Map<string, number>(), waits = new Map<number, Set<number>>(ways.map((w) => [w.id, new Set<number>()]));
  ways.forEach((a, i) => ways.slice(i + 1).forEach((c) => {
    if (a.way === c.way && ((ring && !two) || Math.abs(a.start - c.start) < (two ? 27 : 50))) return; // one behind the other
    const meet = two && a.way !== c.way ? meetsInTwo : (p: Way, q: Way) => meets(p, q, ring && !two);
    const ac = meet(a, c), ca = meet(c, a);
    if (a.way === c.way) {
      if (ac !== null && ca !== null) unclear.push(`${a.name} ו${c.name} באים מאותו כביש, והחצים שלהם נחתכים. ${two ? TWO_RULE : b.place === "two_left" ? LANE_RULE : "פונים שמאלה מהצד השמאלי וימינה מהצד הימני."}`);
      return;
    }
    if (ac !== null) clear.set(`${a.id} ${c.id}`, ac);
    if (ca !== null) clear.set(`${c.id} ${a.id}`, ca);
    if (ring || ac === null || ca === null) return;
    const v = decide(b, a, c);
    if (v && "unclear" in v) unclear.push(v.unclear);
    else if (v) {
      waits.get(v.second.id)!.add(v.first.id);
      reasons.push(`${v.first.name} לפני ${v.second.name}: ${v.why}.`);
    }
  }));
  if (ring && ways.length > 1) reasons.push(`במעגל תנועה: מי שנכנס נותן זכות קדימה למי שכבר נמצא בתוכו${two ? ", בשני הנתיבים" : ""}.`);

  if (two && ways.length > 1) reasons.push(TWO_RULE);

  // Everybody waits for somebody: four that come together, for example. A car also waits for the one in front of it.
  const left = new Map(ways.map((w) => [w.id, new Set([...waits.get(w.id)!, ...ways.filter((o) => o !== w && o.way === w.way && o.line < w.line).map((o) => o.id)])]));
  for (let free = [...left].filter(([, s]) => !s.size); free.length; free = [...left].filter(([, s]) => !s.size)) {
    for (const [id] of free) { left.delete(id); left.forEach((s) => s.delete(id)); }
  }
  if (left.size && !unclear.length) unclear.push(`${[...left.keys()].map((id) => byId.get(id)!.name).join(", ")}: כל אחד מהם צריך לחכות לאחר, והתקנות לא קובעות מי ראשון. בכביש אחד מוותר ומסמן לאחר לעבור.`);

  for (const w of ring && !two ? [] : ways) {
    const wrong = wrongSide(b.place, w);
    if (wrong) notes.push(`${w.name}: ${wrong}`);
  }
  for (const w of ways) if ((w.item.state === 1 || w.item.state === 2) && w.item.state !== w.turn && !ring) notes.push(`${w.name}: האיתות לא מתאים לחץ.`);
  if (ways.length) for (const i of b.items) if (isVehicle(i) && approach(b.place, i) && !routesOf(b).some((r) => r.id === i.id)) notes.push(`ל${nameOf(i.what)} אין חץ, ולכן הוא לא נוסע.`);

  const gate: Order["gate"] = (m, all, second, plan) => {
    const w = byId.get(m.start.id);
    if (!w || m.s > w.line + 2) return Infinity; // it is already in: it goes on
    const toLine = Math.max(0, w.line - m.s);
    if (!ring && m.rest < 1 && b.items.some((i) => i.what === "sign_302" && wayOf(i.angle) === w.way) && !lit(b, w.way)) return toLine;
    for (const o of all) {
      const other = byId.get(o.start.id), until = other && clear.get(`${other.id} ${w.id}`);
      if (!other || until === undefined || o.done || o.s >= until) continue;
      if (o.s > other.line + 2) return toLine;
      const red = o.stops.some(({ at, light }) => at - o.s >= -2 && [0, 1].includes(shown(light, second, plan)));
      if (waits.get(w.id)!.has(other.id) && !red) return toLine;
    }
    return Infinity;
  };
  const teach = (id: number) => {
    const w = byId.get(id);
    if (!w || (ring && !two)) return [];
    const wrong = wrongSide(b.place, w);
    if (two) return [wrong ?? (inLeft(w) ? TWO_LEFT : TWO_RIGHT)];
    return wrong ? [wrong] : w.turn === 1 ? [RIGHT_RULE] : isLeft(w) && isMarked(b.place, w) ? [w.start > 300 ? FROM_RIGHT : FROM_LEFT] : isLeft(w) ? [leftRule(isOneWay(b.place, w.way), isOneWay(b.place, w.out))] : [];
  };
  return { reasons, unclear, notes, teach, gate, count: ways.length };
}

// ---- From which side, and to which side ----

const isLeft = (w: Way) => w.turn === 2 && (w.out - w.way + 360) % 360 === 270; // and not a U turn
const RIGHT_RULE = "פנייה ימינה: תמיד מהצד הימני, ונכנסים לצד הימני.";
const leftRule = (from: boolean, to: boolean) => `פנייה שמאלה מ${from ? "חד" : "דו"}-סטרי ל${to ? "חד" : "דו"}-סטרי: מצד ${from ? "שמאל" : "ימין"} לצד ${to ? "שמאל" : "ימין"}.`;

const TWO_RULE = "הנהיגה הנכונה: ימינה וישר מהנתיב הימני, שמאלה ופרסה מהנתיב השמאלי. אם יש חיצים על הכביש, נוסעים לפיהם.";
const TWO_RIGHT = "ימינה וישר: נכנסים מהנתיב הימני, ונשארים בנתיב החיצוני עד היציאה.";
const TWO_LEFT = "שמאלה ופרסה: נכנסים מהנתיב השמאלי ונוסעים בנתיב הפנימי. לפני היציאה מאותתים ימינה ובודקים שהנתיב החיצוני פנוי. יוצאים לנתיב השמאלי, וחוזרים לימני כשהוא פנוי.";
const LANE_RULE = "כשהסימון מתיר לפנות שמאלה משני נתיבים, כל אחד נשאר בנתיב שלו: מהימני לימני, מהשמאלי לשמאלי.";
const FROM_RIGHT = "פנייה שמאלה מהנתיב הימני לנתיב הימני. כך לא צריך להחליף נתיב אחרי הפנייה.";
const FROM_LEFT = "פנייה שמאלה מהנתיב השמאלי לנתיב השמאלי. גם זה בסדר, ואחרי הפנייה חוזרים לנתיב הימני כשהוא פנוי. עדיף לפנות מהנתיב הימני.";
/** A left turn from a road that is marked for it in both lanes. */
const isMarked = (place: Place, w: Way) => place === "two_left" && w.way === 0;

function wrongSide(place: Place, w: Way): string | null {
  if (isAgainst(place, w.way) || isAgainst(place, w.out)) return "החץ נגד כיוון הנסיעה בכביש חד-סטרי.";
  if (place === "ring_two") return w.start < 300 ? "החץ מתחיל בצד הנגדי של הכביש." : inLeft(w) === (w.turn === 2) ? null : `החץ מהנתיב הלא נכון. ${TWO_RULE}`;
  if (isMarked(place, w)) {
    if (isLeft(w)) return w.start > 300 === w.end < 375 ? null : `החץ לא מתאים. ${LANE_RULE}`;
    return w.start < 300 ? "הנתיב השמאלי מסומן לפנייה שמאלה בלבד." : null;
  }
  const from = isOneWay(place, w.way), to = isOneWay(place, w.out);
  if (!from && w.start < 290) return "החץ מתחיל בצד הנגדי של הכביש.";
  if (w.turn === 1 && (w.start < 300 || w.end < 375)) return `החץ לא מתאים. ${RIGHT_RULE}`;
  if (isLeft(w) && ((from && w.start > 300) || (to ? w.end < 375 : w.end > 375))) return `החץ לא מתאים. ${leftRule(from, to)}`;
  return null;
}

const lit = (b: Board, way: number) => b.items.some((i) => i.what === "light" && i.state !== 5 && wayOf(i.angle) === way);

// ---- Arrows by the signal ----

/** As if the vehicle comes from below: how far it is from the middle, or null when it does not stand in the lane towards the junction. */
function approach(place: Place, i: Item): { way: number; x: number; y: number } | null {
  const way = wayOf(i.angle);
  if (!hasPriority(place) || Math.abs(short(i.angle - way)) > 25 || (place === "tee" && way === 180) || isAgainst(place, way)) return null;
  const [x, y] = turnBy([i.x, i.y], -way);
  if (place === "ring_two") {
    const two = x < 354 ? 327 : 381;
    return Math.abs(x - two) < 27 && y - reach(i.what) * i.size > 575 ? { way, x: two, y } : null;
  }
  const lane = isOneWay(place, way) && x < 300 ? 260 : 340;
  return Math.abs(x - lane) < 36 && y - reach(i.what) * i.size > (place === "roundabout" ? 540 : 460) ? { way, x: lane, y } : null;
}
const turnBy = ([x, y]: Point, by: number): Point => {
  const a = (by * Math.PI) / 180, dx = x - MIDDLE.x, dy = y - MIDDLE.y;
  return [Math.round(MIDDLE.x + dx * Math.cos(a) - dy * Math.sin(a)), Math.round(MIDDLE.y + dx * Math.sin(a) + dy * Math.cos(a))];
};

/** The way of a vehicle that comes from below in the lane `x`: 0 straight, 1 right, 2 left, 3 a U turn (in a roundabout). `out` is how far the roads go: up, and to the sides. `oneWay`: the road it turns into. */
function path(place: Place, x: number, front: number, goes: number, out: { up: number; side: number }, oneWay: boolean): Point[] {
  if (isRound(place)) {
    const two = place === "ring_two", inner = two && x < 354, r = !two ? 127 : inner ? TWO.inner : TWO.outer;
    const at = (deg: number): Point => [300 + r * Math.sin((deg * Math.PI) / 180), 375 + r * Math.cos((deg * Math.PI) / 180)];
    const quarter = [90, 0, 180, 270][goes], end = quarter % 180 === 90 ? out.up : out.side;
    const ring = Array.from({ length: Math.round((20 + quarter) / 5) + 1 }, (_, i) => at(35 + i * 5));
    if (two) {
      const lane = x - 300, bend = inner ? [[30, 172], [46, 125]] : [[86, 173]]; // from the middle: aside, and back
      const circle = Array.from({ length: Math.round((6 + quarter) / 6) + 1 }, (_, i) => at(42 + i * 6));
      const wayOut = [...bend.map(([a, c]): Point => [300 + c, 375 + a]).reverse(), [515, 375 + lane], [300 + end, 375 + lane]] as Point[];
      return [[x, front], [x, 590], ...bend.map(([a, c]): Point => [300 + a, 375 + c]), ...circle, ...wayOut.map((p) => turnBy(p, -quarter))];
    }
    return [[340, front], [340, 565], [350, 515], ...ring, ...([[443, 425], [490, 415], [300 + end, 415]] as Point[]).map((p) => turnBy(p, -quarter))];
  }
  const far = 300 - out.side;
  if (goes === 1 && x === 260) return [[260, front], [260, 480], [264, 450], [284, 426], [320, 416], [410, 415], [300 + out.side, 415]];
  if (goes === 1) return [[340, front], [340, 480], [343, 450], [356, 428], [380, 417], [410, 415], [300 + out.side, 415]];
  // Before the middle, so that two who turn left opposite each other do not meet.
  if (goes === 2 && x === 340 && place === "two_left") return [[340, front], [340, 480], [337, 440], [324, 396], [297, 361], [256, 341], [210, 335], [far, 335]];
  if (goes === 2 && x === 260) return oneWay
    ? [[260, front], [260, 495], [257, 468], [246, 441], [226, 423], [198, 416], [165, 415], [far, 415]]
    : [[260, front], [260, 470], [258, 420], [249, 378], [229, 350], [200, 337], [165, 335], [far, 335]];
  if (goes === 2 && oneWay) return [[340, front], [340, 485], [335, 455], [317, 430], [288, 418], [250, 415], [far, 415]];
  if (goes === 2) return [[340, front], [340, 480], [334, 450], [300, 415], [240, 354], [208, 337], [180, 335], [far, 335]];
  return [[x, front], [x, 375 - out.up]];
}

/** The vehicles that stand before the junction and have no arrow yet. */
export const withoutArrow = (b: Board): Item[] => {
  const has = new Set(routesOf(b).map((r) => r.id));
  return b.items.filter((i) => isVehicle(i) && !has.has(i.id) && approach(b.place, i));
};

const arrowOf = (b: Board, i: Item, goes: number, color: Color) => {
  const { way, x, y } = approach(b.place, i)!, upright = way % 180 === 0, out = upright ? { up: 335, side: 275 } : { up: 275, side: 320 };
  return draw(b, { color, arrow: true, points: path(b.place, x, y - reach(i.what) * i.size, goes, out, isOneWay(b.place, (way + [0, 90, 270, 180][goes]) % 360)).map((p) => turnBy(p, way)) });
};
/** A signal cannot say it is a U turn, so in a roundabout it has a button. */
export const canUTurn = (b: Board, i: Item) => isRound(b.place) && isVehicle(i) && !!approach(b.place, i);
/** An arrow for a U turn, instead of the arrow it has. */
export function uTurn(b: Board, i: Item, color: Color): Board {
  const strokes = b.strokes.filter((s) => !routesOf({ ...b, strokes: [s] }).some((r) => r.id === i.id));
  return canUTurn(b, i) ? arrowOf({ ...b, strokes }, i, 3, color) : b;
}
/** Gives each of them an arrow by its signal: right, left, or straight without one. From the foot of a T there is no straight, and nobody gets an arrow against a one-way road. */
export function arrows(b: Board, color: Color): Board {
  let next = b;
  for (const i of withoutArrow(b)) {
    const { way } = approach(b.place, i)!, goes = i.state === 1 || i.state === 2 ? i.state : 0;
    if (b.place === "tee" && ((way === 0 && goes === 0) || (way === 90 && goes === 2) || (way === 270 && goes === 1))) continue;
    const to = (way + [0, 90, 270][goes]) % 360;
    if (isAgainst(b.place, to)) continue;
    next = arrowOf(next, i, goes, color);
  }
  return next;
}
