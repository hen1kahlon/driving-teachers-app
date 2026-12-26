// The drawing board of the teacher: what is on it and how it changes. No screen and no network here.
// The board is 600 wide and 720 high. Angle 0 faces up, clockwise.

export const W = 600, H = 720;

export const PLACES = {
  junction: "צומת", tee: "צומת T", roundabout: "כיכר", road: "כביש דו-סטרי", lanes: "כמה נתיבים", highway: "דרך מהירה ושול",
  crosswalk: "מעבר חצייה", parking: "חניה לצד הכביש", railway: "מסילת ברזל", empty: "דף ריק",
} as const;
export type Place = keyof typeof PLACES;

const CAR = ["רגיל", "איתות ימינה", "איתות שמאלה", "בלימה"], ONE = [""], KERB = ["קצרה", "בינונית", "ארוכה"];
type About = { name: string; looks: string[]; half: number; kind: "drives" | "stands" | "flat" };
/** What can be put on the board. `looks` are its states, by their number in `state`: only add at the end. `half` is half its length. */
export const THINGS = {
  car_blue: { name: "רכב כחול", looks: CAR, half: 41, kind: "drives" }, car_red: { name: "רכב אדום", looks: CAR, half: 41, kind: "drives" },
  car_white: { name: "רכב לבן", looks: CAR, half: 41, kind: "drives" }, car_yellow: { name: "רכב צהוב", looks: CAR, half: 41, kind: "drives" },
  bus: { name: "אוטובוס", looks: CAR, half: 78, kind: "drives" }, truck: { name: "משאית", looks: CAR, half: 72, kind: "drives" }, emergency: { name: "רכב ביטחון", looks: CAR, half: 47, kind: "drives" },
  motorcycle: { name: "אופנוע", looks: ONE, half: 34, kind: "drives" }, bicycle: { name: "אופניים", looks: ONE, half: 32, kind: "drives" }, person: { name: "הולך רגל", looks: ONE, half: 20, kind: "drives" },
  light: { name: "רמזור", looks: ["אדום", "אדום צהוב", "ירוק", "צהוב", "ירוק מהבהב", "צהוב מהבהב", "מתחלף לבד"], half: 54, kind: "stands" },
  walk_light: { name: "רמזור להולכי רגל", looks: ["אדום", "ירוק", "ירוק מהבהב"], half: 54, kind: "stands" },
  walk_flash: { name: "צהוב מהבהב, הולכי רגל", looks: ONE, half: 54, kind: "stands" },
  island: { name: "אי תנועה", looks: ["מוארך", "משולש", "צבוע על הכביש"], half: 62, kind: "flat" },
  kerb_blue: { name: "מדרכה כחול לבן", looks: KERB, half: 55, kind: "flat" }, kerb_red: { name: "מדרכה אדום לבן", looks: KERB, half: 55, kind: "flat" }, kerb_black: { name: "מדרכה שחור לבן", looks: KERB, half: 55, kind: "flat" },
} satisfies Record<string, About>;
export type Thing = keyof typeof THINGS;
/** Half the length of a kerb, by its state. */
export const KERB_HALF = [55, 95, 150];

/** Signs cut from the official board of 2020, by their number (public/board). */
export const SIGNS: Record<string, string> = {
  302: "עצור", 301: "תן זכות קדימה", 303: "מעגל תנועה", 306: "מעבר חצייה", 402: "אין כניסה", 309: "לך זכות קדימה", 307: "תן זכות קדימה בקטע צר",
  428: "אסור לפנות ימינה", 429: "אסור לפנות שמאלה", 431: "אסור פניית פרסה שמאלה", 420: "אסור לעקוף", 432: "אסור לחנות", 433: "אסור לעצור ולחנות", 626: "חניה", 426: "מהירות מותרת 40",
  203: "סע ישר", 206: "סע ימינה", 207: "סע שמאלה", 201: "סע ישר או ימינה", 202: "סע ישר או שמאלה", 214: "עבור מימין",
  122: "רמזור לפניך", 121: "מעגל תנועה לפניך", 114: "צומת לפניך", 135: "מעבר חצייה לפניך", 129: "מסילת ברזל לפניך", 133: "מפגש מסילת ברזל", 102: "עקומה ימינה", 103: "עקומה שמאלה", 141: "סכנת החלקה", 144: "פסי האטה",
};

export const COLORS = { red: "#dc2626", yellow: "#facc15", white: "#ffffff", blue: "#2563eb", black: "#111827" } as const;
export type Color = keyof typeof COLORS;

export type Item = { id: number; what: Thing | `sign_${string}`; x: number; y: number; angle: number; size: number; state: number };
export type Stroke = { id: number; color: Color; arrow: boolean; points: [number, number][] };
export type Board = { place: Place; items: Item[]; strokes: Stroke[] };

export const EMPTY: Board = { place: "junction", items: [], strokes: [] };
export const MAX_ITEMS = 40, MAX_STROKES = 80, MAX_POINTS = 600;

export const isSign = (what: string): what is `sign_${string}` => what.startsWith("sign_") && Object.hasOwn(SIGNS, what.slice(5));
const isThing = (what: string): what is Thing => Object.hasOwn(THINGS, what);
export const nameOf = (what: Item["what"]) => (isSign(what) ? `תמרור: ${SIGNS[what.slice(5)]}` : THINGS[what as Thing].name);
export const looksOf = (what: Item["what"]): string[] => (isThing(what) ? THINGS[what].looks : ONE);
export const statesOf = (what: Item["what"]) => looksOf(what).length;
export const kindOf = (what: Item["what"]): About["kind"] => (isThing(what) ? THINGS[what].kind : "stands");
export const isKerb = (what: Item["what"]) => what.startsWith("kerb_");
/** Half the height of the picture: how far the turning handle stands. */
export const reach = (what: Item["what"]) => (isThing(what) ? THINGS[what].half : 52);
/** What lies on the road is under the cars, and what stands on a pole is over them. */
const LAYER = { flat: 0, drives: 1, stands: 2 };
export const layered = (items: Item[]) => [...items].sort((a, b) => LAYER[kindOf(a.what)] - LAYER[kindOf(b.what)]);

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const inside = (x: number, y: number) => ({ x: clamp(Math.round(x), 15, W - 15), y: clamp(Math.round(y), 15, H - 15) });
const nextId = (b: Board) => Math.max(0, ...b.items.map((i) => i.id), ...b.strokes.map((s) => s.id)) + 1;

/** Where the asphalt ends: left and right, and of the crossing road above and below. */
export const EDGES: Record<Place, { x: [number, number]; y?: [number, number] }> = {
  junction: { x: [220, 380], y: [295, 455] }, tee: { x: [220, 380], y: [295, 455] }, roundabout: { x: [220, 380], y: [295, 455] },
  road: { x: [220, 380] }, crosswalk: { x: [220, 380] }, railway: { x: [220, 380] }, empty: { x: [220, 380] },
  lanes: { x: [140, 460] }, highway: { x: [130, 470] }, parking: { x: [220, 456] },
};

// x, y and angle. Cars start in the right lane below. Signs and lights stand to the right of the drivers they are for,
// and their angle is the way those drivers go. A kerb has the road on its left.
type Spot = [number, number, number];
const LANE: Spot[] = [[340, 640, 0], [340, 540, 0], [260, 80, 180], [260, 180, 180], [540, 335, 270], [440, 335, 270], [60, 415, 90], [160, 415, 90]];
const UP_DOWN: Spot[] = [...LANE.slice(0, 4), [340, 440, 0], [260, 280, 180]];
const LANES: Spot[] = [[342, 640, 0], [420, 600, 0], [258, 80, 180], [180, 120, 180], [342, 540, 0], [420, 500, 0], [258, 180, 180], [180, 220, 180]];
const HIGHWAY: Spot[] = [[345, 640, 0], [265, 580, 0], [185, 520, 0], [345, 500, 0], [265, 440, 0], [185, 380, 0], [345, 360, 0], [265, 300, 0]]; // all go one way
const ISLAND: Spot[] = [[300, 590, 0], [300, 150, 180], [500, 375, 270], [100, 375, 90]];
function spotsOf(place: Place, what: Item["what"]): Spot[] {
  const { x: [l, r], y } = EDGES[place];
  if (what === "island") return ISLAND;
  if (isKerb(what)) return [[r + 12, 620, 0], [l - 12, 620, 180], [r + 12, 130, 0], [l - 12, 130, 180]];
  if (what !== "person" && kindOf(what) === "drives") return place === "lanes" ? LANES : place === "highway" ? HIGHWAY : y ? LANE : UP_DOWN;
  const other = place === "highway" ? 0 : 180;
  const [near, far] = [r + 62, Math.min(r + 152, W - 28)], [left, edge] = [l - 62, Math.max(l - 152, 28)];
  return [[near, 530, 0], [far, 530, 0], [near, 640, 0], [far, 640, 0], [left, 230, other], [edge, 230, other], [left, 115, other], [edge, 115, other],
    ...[near, far].map((x): Spot => [x, 230, y ? 270 : 0]), ...[left, edge].map((x): Spot => [x, 530, y ? 90 : other])];
}

export function add(b: Board, what: Item["what"]): Board {
  if (b.items.length >= MAX_ITEMS) return b;
  const n = b.items.length;
  const room = (i: Item) => (kindOf(what) === "drives" && kindOf(i.what) === "drives" ? reach(what) + reach(i.what) * i.size - 5 : 45);
  const free = spotsOf(b.place, what).find(([x, y]) => b.items.every((i) => Math.hypot(i.x - x, i.y - y) > room(i)));
  // No room left: a car goes to the middle, and what belongs to the side of the road stays there.
  const [l, r] = EDGES[b.place].x, off = isKerb(what) ? 12 : 62, down = ((n * 53) % 150) + (n % 4 < 2 ? 520 : 90);
  const side: Spot = n % 2 ? [r + off, down, 0] : [l - off, down, b.place === "highway" ? 0 : 180];
  const [x, y, angle] = free ?? (kindOf(what) === "drives" || what === "island" ? [W / 2 + ((n * 37) % 200) - 100, H / 2 + ((n * 53) % 200) - 100, 0] : side);
  return { ...b, items: [...b.items, { id: nextId(b), what, x, y, angle, size: 1, state: 0 }] };
}

/** A kerb that is dragged close to the edge of the road holds on to it. */
export function snapped(b: Board, i: Item, to: { x: number; y: number }) {
  if (!isKerb(i.what) || i.angle % 90) return to;
  const { x: [l, r], y } = EDGES[b.place], off = 12 * i.size;
  const hold = (n: number, edge: number | undefined) => (edge !== undefined && Math.abs(n - edge) < 16 ? edge : n);
  if (i.angle === 0) return { ...to, x: hold(to.x, r + off) };
  if (i.angle === 180) return { ...to, x: hold(to.x, l - off) };
  return { ...to, y: hold(to.y, i.angle === 90 ? y && y[1] + off : y && y[0] - off) };
}

export const change = (b: Board, id: number, to: Partial<Omit<Item, "id" | "what">>): Board => ({ ...b, items: b.items.map((i) => (i.id === id ? { ...i, ...to } : i)) });
export const turned = (angle: number, by: number) => (((Math.round(angle + by) % 360) + 360) % 360);
export const resized = (size: number, by: number) => clamp(Math.round((size + by) * 100) / 100, 0.6, 2);
export const remove = (b: Board, id: number): Board => ({ ...b, items: b.items.filter((i) => i.id !== id), strokes: b.strokes.filter((s) => s.id !== id) });

export function draw(b: Board, s: Omit<Stroke, "id">): Board {
  const [first] = s.points;
  const far = Math.max(...s.points.map(([x, y]) => Math.hypot(x - first[0], y - first[1])));
  if (b.strokes.length >= MAX_STROKES || (s.arrow && far < 15)) return b; // a touch by mistake is not an arrow
  return { ...b, strokes: [...b.strokes, { ...s, id: nextId(b) }] };
}

/** The line as an SVG path. One point is a dot. */
export const pathOf = (points: [number, number][]) => (points.length === 1 ? `M${points[0]}h0.1` : `M${points.map((p) => p.join(" ")).join("L")}`);

/** The two short lines of the arrow head, in the direction of the last part of the line. */
export function headOf(points: [number, number][]): string {
  const [x, y] = points[points.length - 1];
  const from = [...points].reverse().find(([a, b]) => Math.hypot(x - a, y - b) > 18) ?? points[0];
  const a = Math.atan2(y - from[1], x - from[0]);
  const side = (d: number) => `${(x - 28 * Math.cos(a + d)).toFixed(1)} ${(y - 28 * Math.sin(a + d)).toFixed(1)}`;
  return `M${side(0.55)}L${x} ${y}L${side(-0.55)}`;
}

// ---- Driving along an arrow ----

type Point = [number, number];
export type Route = { id: number; points: Point[]; length: number; back: boolean };
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengthOf = (p: Point[]) => p.slice(1).reduce((sum, q, i) => sum + dist(p[i], q), 0);

/** The same line in even steps, without the shaking of the finger. The ends stay where they are. */
function smooth(line: Point[]): Point[] {
  const steps = Math.max(2, Math.round(lengthOf(line) / 8));
  const step = lengthOf(line) / steps;
  let p: Point[] = [line[0]], left = step;
  for (let i = 1; i < line.length; i++) {
    let a = line[i - 1], d = dist(a, line[i]);
    while (d >= left && d > 0 && p.length < steps) {
      a = [a[0] + ((line[i][0] - a[0]) * left) / d, a[1] + ((line[i][1] - a[1]) * left) / d];
      p.push(a);
      d = dist(a, line[i]);
      left = step;
    }
    left -= d;
  }
  p.push(line[line.length - 1]);
  for (let pass = 0; pass < 2; pass++) p = p.map((_, i) => {
    const near = Math.min(3, i, p.length - 1 - i), part = p.slice(i - near, i + near + 1);
    return [part.reduce((s, q) => s + q[0], 0) / part.length, part.reduce((s, q) => s + q[1], 0) / part.length];
  });
  return p;
}

/** Which vehicle goes along which arrow: an arrow belongs to the vehicle it starts at, and the last arrow of a vehicle counts. */
export function routesOf(b: Board): Route[] {
  const movers = b.items.filter((i) => kindOf(i.what) === "drives"), routes = new Map<number, Route>();
  for (const s of b.strokes) {
    if (!s.arrow) continue;
    const [first] = s.points;
    const away = (i: Item) => {
      const a = (i.angle * Math.PI) / 180, half = reach(i.what) * i.size, dx = first[0] - i.x, dy = first[1] - i.y;
      const along = clamp(dx * Math.sin(a) - dy * Math.cos(a), -half, half);
      return Math.hypot(dx - along * Math.sin(a), dy + along * Math.cos(a));
    };
    const i = movers.reduce<Item | null>((best, m) => (away(m) < 45 && (!best || away(m) < away(best)) ? m : best), null);
    if (!i) continue;
    const from: Point = [i.x, i.y], out = s.points.findIndex((p) => dist(p, from) > 40);
    const points = smooth([from, ...(out < 0 ? s.points.slice(-1) : s.points.slice(out))]);
    const length = lengthOf(points);
    if (length < 15) continue;
    const ahead = points[Math.min(points.length - 1, 5)], a = (i.angle * Math.PI) / 180;
    const forward = ((ahead[0] - i.x) * Math.sin(a) - (ahead[1] - i.y) * Math.cos(a)) / (dist(ahead, from) || 1);
    // An arrow that starts backwards is a car in reverse. A person or a bicycle just turns around.
    routes.set(i.id, { id: i.id, points, length, back: forward < -0.5 && looksOf(i.what) === CAR });
  }
  return [...routes.values()];
}

/** Milliseconds from start to stop. */
export const timeOf = (r: Route) => 700 + (r.length / 130) * 1000;

/** Where it is after part `t` (0 to 1) of the way: starts and stops softly, and faces the way it goes. */
export function placeAt(r: Route, start: Item, t: number): { x: number; y: number; angle: number } {
  const k = clamp(t, 0, 1), done = k * k * (3 - 2 * k), last = r.points.length - 1;
  const at = (n: number): Point => {
    const c = clamp(n, 0, last), i = Math.min(last - 1, Math.floor(c)), [p, q] = [r.points[i], r.points[i + 1]];
    return [p[0] + (q[0] - p[0]) * (c - i), p[1] + (q[1] - p[1]) * (c - i)];
  };
  const n = done * last, [x, y] = at(n), a = at(n - 3), b = at(n + 3);
  const way = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + (r.back ? 270 : 90);
  const turn = ((((way - start.angle) % 360) + 540) % 360) - 180; // the short way round
  const eased = Math.min(1, (done * r.length) / Math.min(50, r.length / 2));
  return { x, y, angle: start.angle + turn * eased };
}

/** Reads a board that was kept on the phone. Anything that is not right is left out, so an old one never breaks the screen. */
export function read(text: string | null): Board {
  try {
    const v = JSON.parse(text ?? "") as Partial<Record<keyof Board, unknown>>;
    const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
    const seen = new Set<number>();
    const fresh = (id: unknown) => num(id) && !seen.has(id) && !!seen.add(id);
    const items = (Array.isArray(v.items) ? (v.items as Item[]) : []).slice(0, MAX_ITEMS)
      .filter((i) => i && typeof i.what === "string" && (isThing(i.what) || isSign(i.what)) && [i.x, i.y, i.angle, i.size, i.state].every(num) && fresh(i.id))
      .map((i) => ({ id: i.id, what: i.what, ...inside(i.x, i.y), angle: turned(i.angle, 0), size: resized(i.size, 0), state: Math.abs(Math.trunc(i.state)) % statesOf(i.what) }));
    const strokes = (Array.isArray(v.strokes) ? (v.strokes as Stroke[]) : []).slice(0, MAX_STROKES)
      .filter((s) => s && typeof s.color === "string" && Object.hasOwn(COLORS, s.color) && Array.isArray(s.points) && s.points.length > 0 && s.points.length <= MAX_POINTS && s.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(num)) && fresh(s.id))
      .map((s) => ({ id: s.id, color: s.color, arrow: s.arrow === true, points: s.points }));
    return { place: typeof v.place === "string" && Object.hasOwn(PLACES, v.place) ? (v.place as Place) : EMPTY.place, items, strokes };
  } catch {
    return EMPTY;
  }
}
