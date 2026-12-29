// The drawing board of the teacher: what is on it and how it changes. No screen and no network here.
// The board is 600 wide and 720 high. Angle 0 faces up, clockwise.

export const W = 600, H = 720;

export const PLACES = {
  junction: "צומת", tee: "צומת T", two_one: "מדו-סטרי לחד-סטרי", one_two: "מחד-סטרי לדו-סטרי", one_one: "מחד-סטרי לחד-סטרי", two_left: "חד-סטרי, שמאלה משני נתיבים", roundabout: "מעגל תנועה", ring_two: "מעגל תנועה, שני נתיבים", road: "כביש דו-סטרי", lanes: "כמה נתיבים", highway: "דרך מהירה ושול",
  crosswalk: "מעבר חצייה", parking: "חניה לצד הכביש", railway: "מסילת ברזל", empty: "דף ריק",
} as const;
export type Place = keyof typeof PLACES;
export const isRound = (place: Place) => place === "roundabout" || place === "ring_two";

/** Junctions with a one-way road: the way that is driven in it, for the road up and down and for the road across. The first word of the name is the road from below. */
export const ONE_WAY: Partial<Record<Place, { up?: 0; across?: 270 }>> = { two_one: { across: 270 }, one_two: { up: 0 }, one_one: { up: 0, across: 270 }, two_left: { up: 0, across: 270 } };
/** Is the road in which this way is driven a one-way road? */
export const isOneWay = (place: Place, way: number) => (way % 180 === 0 ? ONE_WAY[place]?.up : ONE_WAY[place]?.across) !== undefined;
export const isAgainst = (place: Place, way: number) => isOneWay(place, way) && (way === 180 || way === 90);

const CAR = ["רגיל", "איתות ימינה", "איתות שמאלה", "בלימה"], ONE = [""], KERB = ["קצרה", "בינונית", "ארוכה"];
type About = { name: string; looks: string[]; half: number; kind: "drives" | "stands" | "flat" };
/** What can be put on the board. `looks` are its states, by their number in `state`: only add at the end. `half` is half its length. */
export const THINGS = {
  car_blue: { name: "רכב כחול", looks: CAR, half: 41, kind: "drives" }, car_red: { name: "רכב אדום", looks: CAR, half: 41, kind: "drives" },
  car_white: { name: "רכב לבן", looks: CAR, half: 41, kind: "drives" }, car_yellow: { name: "רכב צהוב", looks: CAR, half: 41, kind: "drives" },
  bus: { name: "אוטובוס", looks: CAR, half: 78, kind: "drives" }, truck: { name: "משאית", looks: CAR, half: 72, kind: "drives" }, emergency: { name: "רכב ביטחון", looks: CAR, half: 47, kind: "drives" },
  motorcycle: { name: "אופנוע", looks: CAR, half: 34, kind: "drives" }, bicycle: { name: "אופניים", looks: ONE, half: 32, kind: "drives" }, person: { name: "הולך רגל", looks: ONE, half: 20, kind: "drives" },
  light: { name: "רמזור", looks: ["אדום", "אדום צהוב", "ירוק", "צהוב", "ירוק מהבהב", "צהוב מהבהב", "מתחלף לבד", "מתחלף, 60 קמ\"ש ומעלה"], half: 54, kind: "stands" },
  walk_light: { name: "רמזור להולכי רגל", looks: ["אדום", "ירוק", "מתחלף לבד"], half: 54, kind: "stands" },
  walk_flash: { name: "צהוב מהבהב, הולכי רגל", looks: ONE, half: 54, kind: "stands" },
  island: { name: "אי תנועה", looks: ["מוארך", "משולש", "צבוע על הכביש"], half: 62, kind: "flat" },
  kerb_blue: { name: "מדרכה כחול לבן", looks: KERB, half: 55, kind: "flat" }, kerb_red: { name: "מדרכה אדום לבן", looks: KERB, half: 55, kind: "flat" }, kerb_black: { name: "מדרכה שחור לבן", looks: KERB, half: 55, kind: "flat" },
} satisfies Record<string, About>;
export type Thing = keyof typeof THINGS;
/** Half the length of a kerb, by its state. */
export const KERB_HALF = [55, 95, 150];

/** Signs cut from the official board of 2020, by their number (public/board). */
export const SIGNS: Record<string, string> = {
  101: "כביש משובש", 102: "עקומה ימינה", 103: "עקומה שמאלה", 104: "עקומה ימינה ואז שמאלה", 105: "עקומה שמאלה ואז ימינה", 106: "דרך מפותלת", 107: "עקומה חדה, המשך הדרך שמאלה",
  108: "עקומה חדה, המשך הדרך ימינה", 109: "הכביש הולך וצר", 110: "הכביש הולך וצר מימין", 111: "הכביש הולך וצר משמאל", 114: "צומת לפניך", 115: "צומת קמץ ימינה",
  116: "צומת קמץ שמאלה", 117: "צומת קמץ", 118: "צומת קמץ, המשך לשני הכיוונים", 119: "צמתי קמץ, ימינה ואז שמאלה", 120: "צמתי קמץ, שמאלה ואז ימינה", 121: "מעגל תנועה לפניך",
  122: "רמזור לפניך", 123: "התמזגות: דרך צדדית מימין", 124: "התמזגות: דרך צדדית משמאל", 125: "התמזגות: זכות קדימה מימין", 126: "התמזגות: זכות קדימה משמאל",
  127: "גודש בתנועה לפניך", 128: "רכבת מקומית חוצה", 129: "מסילת ברזל לפניך", 130: "מסילת ברזל, 300 מטר", 131: "מסילת ברזל, 200 מטר", 132: "מסילת ברזל, 100 מטר",
  133: "מפגש מסילת ברזל", 134: "מפגש מסילה, יותר ממסילה אחת", 135: "מעבר חצייה לפניך", 136: "הולכי רגל בקרבת מקום", 137: "אופניים בקרבת מקום", 138: "מנהרה לפניך",
  139: "תמרור עצור בהמשך", 140: "ירידה תלולה", 141: "סכנת החלקה", 142: "אבנים מידרדרות מימין", 143: "אבנים מידרדרות משמאל", 144: "פסי האטה", 145: "תנועה דו-סטרית",
  146: "בעלי חיים", 147: "טרקטור או רכב עבודה חוצה", 150: "מקום מסוכן", 151: "תאונה", 152: "רוח צד",
  201: "סע ישר או ימינה", 202: "סע ישר או שמאלה", 203: "סע ישר", 204: "סע ימינה, לפני התמרור", 205: "סע שמאלה, לפני התמרור", 206: "סע ימינה", 207: "סע שמאלה",
  208: "סע ימינה או שמאלה", 209: "סע ישר או פרסה ימינה", 210: "סע ישר או פרסה שמאלה", 211: "סע בפניית פרסה ימינה", 212: "סע בפניית פרסה שמאלה", 213: "עבור מימין או משמאל",
  214: "עבור מימין", 215: "עבור משמאל", 216: "כניסה לדרך מהירה", 217: "קצה הדרך המהירה", 218: "מהירות מזערית 55", 219: "רכב מנועי בלבד", 220: "רחוב משולב",
  221: "קצה רחוב משולב", 222: "אזור מיתון תנועה", 223: "קצה אזור מיתון תנועה", 224: "נתיב אופניים", 225: "קצה נתיב אופניים", 226: "שביל להולכי רגל", 227: "שביל אופניים",
  228: "שביל משותף", 229: "שביל נפרד לכל אחד", 230: "כביש אגרה", 231: "קצה כביש אגרה",
  301: "תן זכות קדימה", 302: "עצור", 303: "מעגל תנועה", 304: "עצור, תמרור נייד", 305: "התקדם בזהירות, תמרור נייד", 306: "מעבר חצייה", 307: "תן זכות קדימה בקטע צר",
  308: "לך זכות קדימה בקטע צר", 309: "לך זכות קדימה", 310: "קצה זכות הקדימה בדרך",
  401: "כביש סגור לכל רכב", 402: "אין כניסה", 405: "אין כניסה לרכב מנועי", 406: "אין כניסה לרכב מסחרי מעל המשקל", 407: "אין כניסה לחומר מסוכן", 408: "אין כניסה לרכב, חוץ מדו-גלגלי",
  409: "אין כניסה לאופנוע", 410: "אין כניסה לטרקטור", 411: "אין כניסה לבעלי חיים", 412: "אין כניסה לאופניים", 413: "אין כניסה להולכי רגל", 414: "אין כניסה למי שמצויר",
  415: "אין כניסה מעל 6 טון", 416: "אין כניסה מעל גובה 4.6", 417: "אין כניסה מעל רוחב 2.1", 418: "אסור ללמד נהיגה", 419: "קצה האיסור ללמד נהיגה", 420: "אסור לעקוף",
  421: "קצה איסור העקיפה", 422: "אסור לעקוף, רכב מעל 4 טון", 423: "קצה איסור העקיפה למשאיות", 424: "אזור דרכים עירוניות", 425: "קצה אזור דרכים עירוניות",
  426: "מהירות מותרת 40", 427: "קצה המהירות המיוחדת", 428: "אסור לפנות ימינה", 429: "אסור לפנות שמאלה", 430: "אסור פניית פרסה ימינה", 431: "אסור פניית פרסה שמאלה",
  432: "אסור לחנות", 433: "אסור לעצור ולחנות", 434: "קצה איסור חניה ועצירה", 435: "אסור לחנות, מעל 10 טון", 436: "קצה איסור חניה למשאיות", 437: "חניית נכה בלבד",
  438: "עצור, מכס", 440: "אין כניסה לרכב מזהם", 441: "קצה האזור לרכב מזהם",
  618: "כביש חד-סטרי", 619: "נוסף נתיב מימין", 620: "נוסף נתיב משמאל", 621: "נתיב מסתיים מימין", 622: "נתיב מסתיים משמאל", 623: "ללא מוצא", 624: "ללא מוצא מימין",
  625: "ללא מוצא משמאל", 626: "חניה", 627: "חניה על המדרכה", 628: "קצה מקום החניה", 633: "מנהרה",
};
/** The parts of the official board, by the first digit of the number. */
export const SIGN_GROUPS = { 1: "אזהרה", 2: "הוריה", 4: "איסורים", 3: "זכות קדימה", 6: "מודיעין" } as const;
export type SignGroup = `${keyof typeof SIGN_GROUPS}`;
export const signsOf = (group: SignGroup) => Object.entries(SIGNS).filter(([n]) => n.startsWith(group));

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
  junction: { x: [220, 380], y: [295, 455] }, tee: { x: [220, 380], y: [295, 455] }, roundabout: { x: [220, 380], y: [295, 455] }, ring_two: { x: [192, 408], y: [267, 483] },
  two_one: { x: [220, 380], y: [295, 455] }, one_two: { x: [220, 380], y: [295, 455] }, one_one: { x: [220, 380], y: [295, 455] }, two_left: { x: [220, 380], y: [295, 455] },
  road: { x: [220, 380] }, crosswalk: { x: [220, 380] }, railway: { x: [220, 380] }, empty: { x: [220, 380] },
  lanes: { x: [140, 460] }, highway: { x: [130, 470] }, parking: { x: [220, 456] },
};

// x, y and angle. Cars start in the right lane below. Signs and lights stand to the right of the drivers they are for,
// and their angle is the way those drivers go. A kerb has the road on its left.
type Spot = [number, number, number];
const LANE: Spot[] = [[340, 640, 0], [340, 540, 0], [260, 80, 180], [260, 180, 180], [540, 335, 270], [440, 335, 270], [60, 415, 90], [160, 415, 90]];
const UP_DOWN: Spot[] = [...LANE.slice(0, 4), [340, 440, 0], [260, 280, 180]];
const LANES: Spot[] = [[342, 640, 0], [420, 600, 0], [258, 80, 180], [180, 120, 180], [342, 540, 0], [420, 500, 0], [258, 180, 180], [180, 220, 180]];
const RING_TWO: Spot[] = [[381, 655, 0], [327, 655, 0], [219, 95, 180], [273, 95, 180], [555, 294, 270], [555, 348, 270], [45, 456, 90], [45, 402, 90]];
const HIGHWAY: Spot[] = [[345, 640, 0], [265, 580, 0], [185, 520, 0], [345, 500, 0], [265, 440, 0], [185, 380, 0], [345, 360, 0], [265, 300, 0]]; // all go one way
const ISLAND: Spot[] = [[300, 590, 0], [300, 150, 180], [500, 375, 270], [100, 375, 90]];
function spotsOf(place: Place, what: Item["what"]): Spot[] {
  const { x: [l, r], y } = EDGES[place];
  if (what === "island") return ISLAND;
  if (isKerb(what)) return [[r + 12, 620, 0], [l - 12, 620, 180], [r + 12, 130, 0], [l - 12, 130, 180]];
  if (what !== "person" && kindOf(what) === "drives") return place === "lanes" ? LANES : place === "ring_two" ? RING_TWO : place === "highway" ? HIGHWAY : ONE_WAY[place] ? LANE.map(([x, y, way]): Spot => (!isAgainst(place, way) ? [x, y, way] : way === 180 ? [260, y === 80 ? 640 : 540, 0] : [x === 60 ? 540 : 440, 415, 270])) : y ? LANE : UP_DOWN;
  const other = place === "highway" ? 0 : 180;
  const [near, far] = [r + 62, Math.min(r + 152, W - 28)], [left, edge] = [l - 62, Math.max(l - 152, 28)];
  const all: Spot[] = [[near, 530, 0], [far, 530, 0], [near, 640, 0], [far, 640, 0], [left, 230, other], [edge, 230, other], [left, 115, other], [edge, 115, other],
    ...[near, far].map((x): Spot => [x, 230, y ? 270 : 0]), ...[left, edge].map((x): Spot => [x, 530, y ? 90 : other])];
  return all.filter(([, , way]) => !isAgainst(place, way));
}

export function add(b: Board, what: Item["what"]): Board {
  if (b.items.length >= MAX_ITEMS) return b;
  const n = b.items.length;
  const room = (i: Item) => (kindOf(what) === "drives" && kindOf(i.what) === "drives" ? reach(what) + reach(i.what) * i.size - 5 : 45);
  const free = spotsOf(b.place, what).find(([x, y]) => b.items.every((i) => Math.hypot(i.x - x, i.y - y) > room(i)));
  // No room left: a car goes to the middle, and what belongs to the side of the road stays there.
  const [l, r] = EDGES[b.place].x, off = isKerb(what) ? 12 : 62, down = ((n * 53) % 150) + (n % 4 < 2 ? 520 : 90);
  const side: Spot = n % 2 || ONE_WAY[b.place]?.up === 0 ? [r + off, down, 0] : [l - off, down, b.place === "highway" ? 0 : 180];
  const [x, y, angle] = free ?? (kindOf(what) === "drives" || what === "island" ? [W / 2 + ((n * 37) % 200) - 100, H / 2 + ((n * 53) % 200) - 100, 0] : side);
  return { ...b, items: [...b.items, { id: nextId(b), what, x, y, angle, size: 1, state: SELF[what] ?? 0 }] };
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

// ---- Traffic lights that change by themselves ----

/** The state in which a light changes by itself. A new light starts with it. */
export const SELF: Record<string, number> = { light: 6, walk_light: 2 };
/** Boards from before the lights changed by themselves: now they all do. */
export const wake = (b: Board): Board => ({ ...b, items: b.items.map((i) => (i.what in SELF ? { ...i, state: SELF[i.what] } : i)) });

export const short = (a: number) => ((((a % 360) + 540) % 360) - 180);
export const wayOf = (angle: number) => (((Math.round(angle / 90) * 90) % 360) + 360) % 360; // 0 up, 90 right, 180 down, 270 left
/** Seconds of one stage: red and yellow 2, green 7, yellow 3, and one more second of red. People: green 7, and 6 to finish crossing. */
export const STAGE = 13;
/** Who goes in which stage: ways of cars, or "walk". */
export type Plan = (number | "walk")[][];
/**
 * The stages of the lights on this board. In Israel green is given with full separation: a car that turns left does not meet
 * the ones that come towards it, and people do not cross in front of turning cars. So two opposite sides go together only if
 * nobody there turns left, and people have a stage of their own.
 */
export function planOf(b: Board): Plan {
  const ways = new Set(b.items.filter((i) => i.what === "light").map((i) => wayOf(i.angle)));
  const left = new Set(EDGES[b.place].y && !isRound(b.place) ? routesOf(b).flatMap((r) => {
    const start = b.items.find((i) => i.id === r.id)!;
    return signalsOf(r, start, b.place).some((s) => s.side === 2) ? [wayOf(start.angle)] : [];
  }) : []);
  const plan: Plan = [];
  for (const pair of [[0, 180], [90, 270]]) {
    const here = pair.filter((w) => ways.has(w));
    if (here.length === 2 && pair.some((w) => left.has(w))) plan.push([here[0]], [here[1]]);
    else if (here.length) plan.push(here);
  }
  if (b.items.some((i) => i.what === "walk_light")) plan.push(["walk"]);
  if (plan.length === 1) plan.push([]); // one light alone is also red for a while
  return plan;
}
/**
 * What a light shows in this second. All the lights of the board follow one clock, one stage after the other.
 * From the guidelines of the Ministry of Transport (software for planning traffic lights, appendix 1, January 2026):
 * red, red and yellow for 2 seconds, green, yellow for 3 seconds. Green blinks for its last 3 seconds only from 60 km/h up.
 * Pedestrians have red and green only, at least 6 seconds of green. The length of the green here is short, for teaching.
 */
export function shown(i: Pick<Item, "what" | "state" | "angle">, second: number, plan: Plan): number {
  if (i.state < (SELF[i.what] ?? 99)) return i.state;
  const who = i.what === "walk_light" ? "walk" : wayOf(i.angle), now = Math.floor(second) % (STAGE * plan.length);
  if (!plan[Math.floor(now / STAGE)]?.includes(who)) return 0;
  const t = now % STAGE;
  if (who === "walk") return t < 7 ? 1 : 0;
  if (t < 2) return 1;
  if (t < 9) return i.state === 7 && t >= 6 ? 4 : 2;
  return t < 12 ? 3 : 0;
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
    // Between two cars in a line, the arrow belongs to the one that starts there: its front, or its back when it goes backwards.
    const [sx, sy] = s.points.find((p) => dist(p, first) > 30) ?? s.points[s.points.length - 1];
    const far = (i: Item) => {
      const a = (i.angle * Math.PI) / 180, half = reach(i.what) * i.size * ((sx - first[0]) * Math.sin(a) - (sy - first[1]) * Math.cos(a) < 0 ? -1 : 1);
      return away(i) + 0.3 * Math.hypot(first[0] - i.x - half * Math.sin(a), first[1] - i.y + half * Math.cos(a));
    };
    const i = movers.reduce<Item | null>((best, m) => (away(m) < 45 && (!best || far(m) < far(best)) ? m : best), null);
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

/** Where it is after `s` of the way, facing the way it goes. */
export function placeAt(r: Route, start: Item, s: number): { x: number; y: number; angle: number } {
  const done = clamp(s / r.length, 0, 1), last = r.points.length - 1;
  const at = (n: number): Point => {
    const c = clamp(n, 0, last), i = Math.min(last - 1, Math.floor(c)), [p, q] = [r.points[i], r.points[i + 1]];
    return [p[0] + (q[0] - p[0]) * (c - i), p[1] + (q[1] - p[1]) * (c - i)];
  };
  const n = done * last, [x, y] = at(n), a = at(n - 3), b = at(n + 3);
  const way = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + (r.back ? 270 : 90);
  const turn = short(way - start.angle); // the short way round
  const eased = Math.min(1, (done * r.length) / Math.min(50, r.length / 2));
  return { x, y, angle: start.angle + turn * eased };
}

type Signal = { from: number; to: number; side: 1 | 2 };
/** When it signals along the way, and to which side: 1 right, 2 left. It starts before the turn and ends after it. */
export function signalsOf(r: Route, start: Item, place: Place): Signal[] {
  const p = r.points, unit = r.length / (p.length - 1);
  if (r.back) { // backwards it signals to the side it goes to
    const a = (start.angle * Math.PI) / 180, [x, y] = p[p.length - 1], aside = (x - start.x) * Math.cos(a) + (y - start.y) * Math.sin(a);
    return Math.abs(aside) > 25 ? [{ from: 0, to: r.length, side: aside > 0 ? 1 : 2 }] : [];
  }
  const way = (i: number) => { const a = p[Math.max(0, i - 3)], b = p[Math.min(p.length - 1, i + 3)]; return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI; };
  const bends: { from: number; to: number; by: number }[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const by = short(way(i + 1) - way(i)), last = bends[bends.length - 1];
    if (Math.abs(by) < 1.2) continue;
    if (last && i - last.to <= 3 && by > 0 === last.by > 0) { last.to = i + 1; last.by += by; } else bends.push({ from: i, to: i + 1, by });
  }
  const real = bends.filter((b) => Math.abs(b.by) > 12), found: Signal[] = [];
  const put = (from: number, to: number, by: number, before: number) => {
    const free = found.length ? found[found.length - 1].to : 0;
    found.push({ from: Math.max(free, from * unit - before), to: to * unit, side: by > 0 ? 1 : 2 });
  };
  if (isRound(place)) { // only the way out, to the right
    const out = real.filter((b) => b.by > 20).pop();
    if (out) put(out.from, out.to, 1, 70);
    return found;
  }
  for (let i = 0; i < real.length; i++) {
    const b = real[i], next = real[i + 1];
    // A bend and the opposite bend: it moved to another lane.
    if (next && b.by * next.by < 0 && Math.abs(b.by) < 65 && Math.abs(next.by) < 65 && Math.abs(b.by + next.by) < 25) { put(b.from, next.to, b.by, 200); i++; }
    else if (Math.abs(b.by) > 30) put(b.from, b.to, b.by, 200);
  }
  return found;
}

/** Where the front of a car stops, by the way it goes: 0 up, 90 right, 180 down, 270 left. Without a line it stops at the light itself. */
const CROSSING = { 0: 502, 90: 173, 180: 248, 270: 427 };
export const STOP_LINES: Partial<Record<Place, Record<number, number>>> = {
  junction: CROSSING, tee: CROSSING, two_one: CROSSING, one_two: CROSSING, one_one: CROSSING, two_left: CROSSING, roundabout: { 0: 562, 90: 113, 180: 188, 270: 487 }, ring_two: { 0: 585, 90: 90, 180: 165, 270: 510 }, crosswalk: { 0: 429, 180: 281 },
};
type Stop = { at: number; light: Item };
export function stopsOf(b: Board, r: Route, start: Item): Stop[] {
  if (r.back) return [];
  const stops: Stop[] = [], unit = r.length / (r.points.length - 1), walks = start.what === "person";
  for (const light of b.items) {
    if (light.what !== (walks ? "walk_light" : "light")) continue;
    const way = wayOf(light.angle), upright = way % 180 === 0, sign = way === 0 || way === 270 ? -1 : 1;
    const { x: ex, y: ey } = EDGES[b.place];
    // A person stops before the road: on either side of it.
    const line = walks ? NaN : STOP_LINES[b.place]?.[way] ?? (upright ? light.y - 42 * sign : light.x);
    const before = walks ? 14 : reach(start.what) * start.size + 4;
    for (let i = 0; i < r.points.length - 1; i++) {
      const angle = placeAt(r, start, i * unit).angle, off = Math.abs(short(angle - way)), [x, y] = r.points[i];
      if (walks) {
        if (off > 45 && off < 135) continue;
        const [lo, hi] = upright ? ey ?? [NaN, NaN] : ex, here = upright ? y : x, next = upright ? r.points[i + 1][1] : r.points[i + 1][0];
        const edge = next > here ? lo : hi, dir = next > here ? 1 : -1;
        if ((edge - here) * dir > 0 && (edge - here) * dir <= before + 8) { stops.push({ at: i * unit, light }); break; }
      } else if (off < 35) {
        const left = (line - (upright ? y : x)) * sign; // how far the middle is from the line
        if (left <= 0) break;
        if (left <= before + 8) { stops.push({ at: Math.max(0, i * unit + left - before), light }); break; }
      }
    }
  }
  return stops;
}

export type Mover = { route: Route; start: Item; s: number; v: number; x: number; y: number; angle: number; state: number; done: boolean; held: boolean; /** Seconds it stood at the line of the junction. */ rest: number; stops: Stop[]; signals: Signal[] };
/** In `state` of a mover: it brakes, whatever else it shows. */
export const BRAKES = 10;
export const ready = (b: Board, only?: number | null): Mover[] => routesOf(b).filter((r) => only == null || r.id === only).map((route) => {
  const start = b.items.find((i) => i.id === route.id)!;
  return { route, start, s: 0, v: 0, x: start.x, y: start.y, angle: start.angle, state: 0, done: false, held: false, rest: 0, stops: stopsOf(b, route, start), signals: looksOf(start.what) === CAR ? signalsOf(route, start, b.place) : [] };
});

const BRAKE = 150, SPEED: Record<string, number> = { person: 45, bicycle: 75 };
/** One small step in time. They stop at a red light and behind the one in front, and signal before they turn. `gate` says how far one may go by the right of way (priority.ts). */
export function forward(all: Mover[], dt: number, second: number, plan: Plan, gate?: (m: Mover, all: Mover[], second: number, plan: Plan) => number): Mover[] {
  const next: Mover[] = [];
  for (const m of all) {
    if (m.done) { next.push({ ...m, v: 0 }); continue; }
    const top = m.route.back ? 60 : SPEED[m.start.what] ?? 115;
    let room = m.route.length - m.s, held = false, waits = false;
    for (const { at, light } of m.stops) {
      const left = at - m.s, now = shown(light, second, plan);
      if (left < -2 || (m.start.what === "person" ? now === 1 : now === 2 || now === 4 || now === 5)) continue;
      if (now === 3 && (m.v * m.v) / (2 * BRAKE) > left + 1) continue; // too late to stop at yellow
      if (left < room) { room = Math.max(0, left); waits = true; held = light.state < SELF[light.what] && room < 1; }
    }
    const line = gate?.(m, all, second, plan) ?? Infinity;
    if (line < room) { room = line; waits = true; held = false; }
    const a = (m.angle * Math.PI) / 180;
    if (!m.route.back && m.start.what !== "person") for (const o of all) {
      if (o === m || o.done || o.route.back || o.start.what === "person" || Math.abs(short(o.angle - m.angle)) > 60) continue;
      const dx = o.x - m.x, dy = o.y - m.y, ahead = dx * Math.sin(a) - dy * Math.cos(a), aside = Math.abs(dx * Math.cos(a) + dy * Math.sin(a));
      const gap = ahead - reach(m.start.what) * m.start.size - reach(o.start.what) * o.start.size - 6;
      if (ahead > 0 && aside < 28 && gap < room) { room = Math.max(0, gap); waits = true; held = o.held && gap < 1; }
    }
    const v = Math.min(top, m.v + 120 * dt, Math.sqrt(2 * BRAKE * room)), stops = room < 0.6;
    const s = stops ? m.s + room : m.s + Math.min(room, v * dt), done = m.route.length - s < 0.5;
    const signal = m.signals.find((g) => s >= g.from && s < g.to)?.side ?? 0;
    const brakes = looksOf(m.start.what) === CAR && (v < m.v - 0.01 || stops || (waits && room < 2)) && !m.route.back;
    next.push({ ...m, ...placeAt(m.route, m.start, s), s, v: stops ? 0 : v, done, held, rest: m.rest + (stops && line < 1 ? dt : 0), state: signal + (brakes ? BRAKES : 0) });
  }
  return next;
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
