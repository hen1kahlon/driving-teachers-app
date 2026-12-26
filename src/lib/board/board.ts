// The drawing board of the teacher: what is on it and how it changes. No screen and no network here.
// The board is 600 wide and 720 high. Angle 0 faces up, clockwise.

export const W = 600, H = 720;

export const PLACES = {
  junction: "צומת", tee: "צומת T", roundabout: "כיכר", road: "כביש דו-סטרי", lanes: "כמה נתיבים", highway: "דרך מהירה ושול",
  crosswalk: "מעבר חצייה", parking: "חניה לצד הכביש", railway: "מסילת ברזל", empty: "דף ריק",
} as const;
export type Place = keyof typeof PLACES;

/** What can be put on the board. `states` is how many looks it has: signals of a car, colours of a traffic light. */
export const THINGS = {
  car_blue: { name: "רכב כחול", states: 4 }, car_red: { name: "רכב אדום", states: 4 }, car_white: { name: "רכב לבן", states: 4 }, car_yellow: { name: "רכב צהוב", states: 4 },
  bus: { name: "אוטובוס", states: 4 }, truck: { name: "משאית", states: 4 }, emergency: { name: "רכב ביטחון", states: 4 },
  motorcycle: { name: "אופנוע", states: 1 }, bicycle: { name: "אופניים", states: 1 }, person: { name: "הולך רגל", states: 1 },
  light: { name: "רמזור", states: 4 },
} as const;
export type Thing = keyof typeof THINGS;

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
export const statesOf = (what: Item["what"]) => (isThing(what) ? THINGS[what].states : 1);

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const inside = (x: number, y: number) => ({ x: clamp(Math.round(x), 15, W - 15), y: clamp(Math.round(y), 15, H - 15) });
const nextId = (b: Board) => Math.max(0, ...b.items.map((i) => i.id), ...b.strokes.map((s) => s.id)) + 1;

// Cars start in the right lane below, signs and lights at the side of the road, where there is still room.
const LANE: [number, number][] = [[340, 640], [340, 540], [260, 80], [260, 180], [540, 335], [440, 335], [60, 415], [160, 415]];
const SIDE: [number, number][] = [[440, 520], [530, 520], [440, 620], [530, 620], [160, 230], [70, 230], [160, 120], [70, 120], [440, 230], [530, 230], [160, 520], [70, 520]];

export function add(b: Board, what: Item["what"]): Board {
  if (b.items.length >= MAX_ITEMS) return b;
  const spots = isSign(what) || what === "light" || what === "person" ? SIDE : LANE;
  const free = spots.find(([x, y]) => b.items.every((i) => Math.hypot(i.x - x, i.y - y) > 45));
  const n = b.items.length;
  const [x, y] = free ?? [W / 2 + ((n * 37) % 200) - 100, H / 2 + ((n * 53) % 200) - 100];
  // On the lane that comes from the other side, and on the crossing road, it faces the way it drives.
  const angle = spots === SIDE ? 0 : y < 200 ? 180 : x > 400 ? 270 : x < 200 ? 90 : 0;
  return { ...b, items: [...b.items, { id: nextId(b), what, x, y, angle, size: 1, state: 0 }] };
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
