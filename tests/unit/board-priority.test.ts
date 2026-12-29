import { describe, expect, it } from "vitest";
import { add, change, draw, EMPTY, forward, planOf, ready, routesOf, SELF, type Board, type Item, type Place } from "@/lib/board/board";
import { arrows, orderOf, uTurn, withoutArrow } from "@/lib/board/priority";

// Cars by the side they come from, and what they do: 0 straight, 1 right, 2 left.
const AT = { south: [340, 640, 0], north: [260, 80, 180], east: [540, 335, 270], west: [60, 415, 90] } as const;
type From = keyof typeof AT;
const CARS = ["car_blue", "car_red", "car_white", "car_yellow"] as const;
const put = (b: Board, what: Item["what"], to: Partial<Item>) => { const n = add(b, what); return change(n, n.items.at(-1)!.id, to); };
function scene(cars: [From, number, Item["what"]?][], more: [Item["what"], From, number?][] = [], place: Place = "junction"): Board {
  let b: Board = { ...EMPTY, place };
  cars.forEach(([from, state, what], n) => { const [x, y, angle] = AT[from]; b = put(b, what ?? CARS[n], { x, y, angle, state }); });
  for (const [what, from, state = 0] of more) b = put(b, what, { angle: AT[from][2], state });
  return arrows(b, "white");
}
/** Runs it: who went into the junction, in order. Also checks that no two cars are ever on top of each other. */
function run(b: Board, seconds = 60) {
  const order = orderOf(b), plan = planOf(b), went: number[] = [];
  expect(order.unclear).toEqual([]);
  let m = ready(b);
  for (let t = 0; t < seconds && !m.every((x) => x.done); t += 1 / 60) {
    m = forward(m, 1 / 60, t, plan, order.gate);
    for (const x of m) if (!went.includes(x.start.id) && Math.abs(x.x - 300) < 80 && Math.abs(x.y - 375) < 80) went.push(x.start.id);
    m.forEach((a, i) => m.slice(i + 1).forEach((c) => { if (!a.done && !c.done) expect(Math.hypot(a.x - c.x, a.y - c.y), `${a.start.what} ${c.start.what} at ${t.toFixed(1)}`).toBeGreaterThan(38); }));
  }
  return { went, done: m.every((x) => x.done), order };
}

describe("right of way on the board", () => {
  it("makes an arrow by the signal, from every side and in every place", () => {
    for (const place of ["junction", "roundabout"] as const) for (const from of Object.keys(AT) as From[]) for (const state of [0, 1, 2]) {
      const b = scene([[from, state]], [], place), name = `${place} ${from} ${state}`;
      expect(routesOf(b), name).toHaveLength(1);
      const end = routesOf(b)[0].points.at(-1)!, way = (AT[from][2] + [0, 90, 270][state]) % 360;
      const out = { 0: end[1] < 120, 90: end[0] > 480, 180: end[1] > 630, 270: end[0] < 120 }[way];
      expect(out, `${name} ends at ${end}`).toBe(true);
      expect(withoutArrow(b), name).toEqual([]);
      expect(run(b, 30).done, name).toBe(true);
    }
  });
  it("without signs, the one from the right goes first", () => {
    expect(run(scene([["south", 0], ["east", 0]])).went).toEqual([2, 1]);
    expect(run(scene([["south", 0], ["west", 0]])).went).toEqual([1, 2]);
    const three = run(scene([["south", 0], ["west", 0], ["east", 0]]));
    expect(three).toMatchObject({ went: [3, 1, 2], done: true });
    expect(three.order.reasons.every((r) => r.includes("בא מימין"))).toBe(true);
  });
  it("who turns left waits for the opposite side and for the right, also without a sign", () => {
    expect(run(scene([["south", 2], ["north", 0]])).went).toEqual([2, 1]);
    expect(run(scene([["south", 2], ["north", 1]])).went).toEqual([2, 1]); // into the same road
    expect(run(scene([["south", 2], ["north", 0], ["east", 0]])).went).toEqual([2, 3, 1]);
    expect(orderOf(scene([["south", 0], ["north", 0]])).reasons).toEqual([]); // they do not meet
    expect(run(scene([["south", 2], ["north", 2]])).order.reasons).toEqual([]); // each passes before the other
  });
  it("a sign is stronger than the right, and a stop sign is a full stop", () => {
    for (const sign of ["sign_301", "sign_302"] as const) expect(run(scene([["south", 0], ["east", 0]], [[sign, "east"]])).went).toEqual([1, 2]);
    expect(run(scene([["south", 0], ["east", 0]], [["sign_309", "south"]])).went).toEqual([1, 2]);
    const alone = scene([["south", 0], ["north", 0]], [["sign_302", "south"]]), order = orderOf(alone);
    let m = ready(alone), stood = 0;
    for (let t = 0; t < 20; t += 1 / 60) { m = forward(m, 1 / 60, t, [], order.gate); if (m[0].v === 0 && !m[0].done) stood += 1 / 60; }
    expect(stood).toBeGreaterThan(0.9);
    expect(stood).toBeLessThan(1.5);
    expect(m.every((x) => x.done)).toBe(true);
  });
  it("two on the priority road that turn left still wait for the opposite side", () => {
    const b = scene([["south", 2], ["north", 0], ["east", 0], ["west", 0]], [["sign_309", "south"], ["sign_309", "north"], ["sign_302", "east"], ["sign_302", "west"]]);
    const { went, done } = run(b);
    expect(done).toBe(true);
    expect(went.slice(0, 2)).toEqual([2, 1]);
  });
  it("an emergency vehicle goes first", () => {
    expect(run(scene([["south", 0], ["west", 0, "emergency"]], [["sign_302", "west"]])).went).toEqual([2, 1]);
  });
  it("says what is not decided, and does not choose", () => {
    const stuck = (b: Board) => orderOf(b).unclear.join(" ");
    expect(stuck(scene([["south", 0], ["north", 0], ["east", 0], ["west", 0]]))).toContain("לא קובעות מי ראשון");
    expect(stuck(scene([["south", 0], ["east", 0]], [["sign_302", "south"], ["sign_302", "east"]]))).toContain("תמרור זהה");
    expect(stuck(scene([["south", 0], ["east", 0]], [["light", "south", 2]]))).toContain("רמזור רק לאחד");
    expect(stuck(scene([["south", 0], ["east", 0]], [["light", "south", 2], ["light", "east", 2]]))).toContain("רמזור ירוק יחד");
  });
  it("lights decide before signs, and yellow that blinks is as if there is no light", () => {
    const all = Object.keys(AT) as From[];
    const b = scene([["south", 2], ["north", 0], ["east", 0], ["west", 2]], all.map((f) => ["light", f, SELF.light]));
    expect(run(b, 120).done).toBe(true);
    expect(run(scene([["south", 0], ["east", 0]], [["light", "south", 5], ["light", "east", 5]])).went).toEqual([2, 1]);
  });
  it("in a roundabout, who is inside goes first", () => {
    for (const turns of [[0, 0, 0, 0], [2, 2, 2, 2], [1, 0, 2, 0]]) {
      const b = scene((Object.keys(AT) as From[]).map((f, i) => [f, turns[i]]), [], "roundabout");
      expect(run(b).done).toBe(true);
    }
    const near = change(scene([["south", 0], ["west", 0]], [], "roundabout"), 2, {}); // the one from the left is already in the circle
    let b: Board = { ...near, strokes: [] };
    b = change(b, 2, { x: 190, y: 440, angle: 150 });
    b = draw(b, { color: "white", arrow: true, points: [[200, 465], [235, 484], [300, 502], [364, 484], [410, 440], [427, 375], [410, 312], [373, 271], [340, 190], [340, 60]] });
    b = arrows(b, "white");
    const order = orderOf(b);
    let m = ready(b);
    for (let t = 0; t < 1.4; t += 1 / 60) m = forward(m, 1 / 60, t, [], order.gate);
    expect(m.find((x) => x.start.id === 1)!.y).toBeGreaterThan(560); // still before the line
  });
  it("cars behind each other wait too", () => {
    let b = scene([["south", 0], ["east", 0]]);
    b = put({ ...b, strokes: [] }, "car_yellow", { x: 340, y: 545, angle: 0, state: 2 });
    b = arrows(b, "white");
    const r = run(b);
    expect(r.done).toBe(true);
    expect(r.went).toEqual([2, 3, 1]);
  });
  it("tells about a signal that does not fit the arrow, and a car without one", () => {
    const b = change(scene([["south", 0], ["east", 0]]), 1, { state: 2 });
    expect(orderOf(b).notes.join()).toContain("האיתות לא מתאים");
    expect(orderOf(put(b, "car_white", { x: 260, y: 80, angle: 180, state: 0 })).notes.join()).toContain("אין חץ");
  });
  it("from the foot of a T there is no straight, so no arrow is invented", () => {
    expect(withoutArrow(scene([["south", 0]], [], "tee"))).toHaveLength(1);
    expect(run(scene([["south", 2], ["east", 0], ["west", 0]], [["sign_301", "south"]], "tee")).went.at(-1)).toBe(1);
  });
  it("every mix of cars and turns ends, without two cars on top of each other", () => {
    const all = Object.keys(AT) as From[], places: [Place, [Item["what"], From, number?][]][] = [
      ["junction", []], ["junction", [["sign_309", "south"], ["sign_309", "north"], ["sign_302", "east"], ["sign_301", "west"]]], ["roundabout", []], ["tee", [["sign_301", "south"]]],
    ];
    const bad: string[] = [];
    let ran = 0;
    for (const [place, more] of places) for (let n = 0; n < 256; n++) {
      const turns = all.map((_, i) => Math.floor(n / 4 ** i) % 4), cars = all.flatMap((f, i): [From, number][] => (turns[i] < 3 && !(place === "tee" && f === "north") ? [[f, turns[i]]] : []));
      if (cars.length < 2) continue;
      const b = scene(cars, more, place), order = orderOf(b), name = `${place} ${more.length} ${cars.join(" ")}`;
      // Without signs, three can also wait for each other in a circle: one from the right, one from the right, and one that turns left.
      if (order.unclear.length) { if (place !== "junction" || more.length || cars.length < 3) bad.push(`unclear: ${name}: ${order.unclear}`); continue; }
      ran++;
      let m = ready(b), t = 0;
      for (; t < 60 && !m.every((x) => x.done); t += 1 / 20) {
        m = forward(m, 1 / 20, t, [], order.gate);
        if (m.some((a, i) => m.slice(i + 1).some((c) => !a.done && !c.done && Math.hypot(a.x - c.x, a.y - c.y) < 38))) { bad.push(`meet: ${name} at ${t.toFixed(1)}`); break; }
      }
      if (t >= 60) bad.push(`never ends: ${name}`);
    }
    expect(bad).toEqual([]);
    expect(ran).toBeGreaterThan(600);
  }, 60_000);
});

describe("from which side a turn starts, and where it ends", () => {
  const one = (place: Place, x: number, y: number, angle: number, state: number) => arrows(put({ ...EMPTY, place }, "car_blue", { x, y, angle, state }), "white");
  const end = (b: Board) => routesOf(b)[0].points.at(-1)!;
  it("a left turn: one-way is the left side, two-way is the right side", () => {
    const cases: [Place, number, number, string][] = [ // the lane it comes from, and the lane it goes to
      ["junction", 340, 335, "מדו-סטרי לדו-סטרי: מצד ימין לצד ימין"], ["two_one", 340, 415, "מדו-סטרי לחד-סטרי: מצד ימין לצד שמאל"],
      ["one_two", 260, 335, "מחד-סטרי לדו-סטרי: מצד שמאל לצד ימין"], ["one_one", 260, 415, "מחד-סטרי לחד-סטרי: מצד שמאל לצד שמאל"],
    ];
    for (const [place, x, y, said] of cases) {
      const b = one(place, x, 640, 0, 2);
      expect(end(b)[1], place).toBe(y);
      expect(end(b)[0], place).toBeLessThan(60);
      expect(orderOf(b).teach(1).join(), place).toContain(said);
      expect(orderOf(b).notes, place).toEqual([]);
      expect(run(b).done, place).toBe(true);
    }
    const across = one("two_one", 540, 415, 270, 2); // out of the one-way road, into the two-way one
    expect(end(across)[0]).toBe(260);
    expect(orderOf(across).teach(1).join()).toContain("מחד-סטרי לדו-סטרי");
  });
  it("a left turn from the wrong side, or to the wrong side, is said", () => {
    expect(orderOf(one("one_two", 340, 640, 0, 2)).teach(1).join()).toContain("לא מתאים");
    const wide = draw(put({ ...EMPTY, place: "two_one" }, "car_blue", { x: 340, y: 640, angle: 0 }), { color: "red", arrow: true, points: [[340, 600], [340, 480], [334, 450], [300, 415], [240, 354], [208, 337], [180, 335], [40, 335]] });
    expect(orderOf(wide).teach(1).join()).toContain("לצד שמאל");
  });
  it("marks that allow a left turn from both lanes: right to right is better, left to left is fine", () => {
    const right = one("two_left", 340, 640, 0, 2), left = one("two_left", 260, 640, 0, 2);
    expect([end(right)[1], end(left)[1]]).toEqual([335, 415]);
    expect(orderOf(right).teach(1).join()).toContain("מהנתיב הימני לנתיב הימני");
    expect(orderOf(left).teach(1).join()).toContain("חוזרים לנתיב הימני כשהוא פנוי");
    const both = arrows(put(put({ ...EMPTY, place: "two_left" }, "car_blue", { x: 260, y: 640, state: 2 }), "car_red", { x: 340, y: 640, state: 2 }), "white");
    expect(run(both)).toMatchObject({ done: true, order: { notes: [], reasons: [] } }); // side by side
    const swap = draw(put({ ...EMPTY, place: "two_left" }, "car_blue", { x: 340, y: 640, angle: 0 }), { color: "red", arrow: true, points: [[340, 600], [340, 485], [335, 455], [317, 430], [288, 418], [250, 415], [25, 415]] });
    expect(orderOf(swap).teach(1).join()).toContain("כל אחד נשאר בנתיב שלו");
    expect(orderOf(one("two_left", 260, 640, 0, 0)).teach(1).join()).toContain("שמאלה בלבד");
  });
  it("a right turn is from the right side on every road", () => {
    for (const place of ["junction", "one_two"] as const) {
      const b = one(place, 340, 640, 0, 1);
      expect(end(b)[1]).toBe(415);
      expect(orderOf(b).teach(1).join()).toContain("תמיד מהצד הימני");
    }
    expect(end(one("two_one", 260, 80, 180, 1))[1]).toBe(335);
    expect(orderOf(one("one_two", 260, 640, 0, 1)).teach(1).join()).toContain("לא מתאים");
  });
  it("nobody is sent against a one-way road, and cars are put only where they may drive", () => {
    expect(routesOf(one("two_one", 340, 640, 0, 1))).toEqual([]);
    const against = draw(put({ ...EMPTY, place: "two_one" }, "car_blue", { x: 340, y: 640, angle: 0 }), { color: "red", arrow: true, points: [[340, 600], [340, 470], [360, 420], [410, 415], [560, 415]] });
    expect(orderOf(against).teach(1).join()).toContain("נגד כיוון הנסיעה");
    for (const place of ["two_one", "one_two", "one_one"] as const) for (const what of ["car_red", "sign_302", "light"] as const) {
      let b: Board = { ...EMPTY, place };
      for (let i = 0; i < 6; i++) b = add(b, what);
      for (const { angle } of b.items) {
        if (place !== "one_two") expect(angle, `${place} ${what}`).not.toBe(90);
        if (place !== "two_one") expect(angle, `${place} ${what}`).not.toBe(180);
      }
    }
  });
  it("two from the same one-way road pass together when each is on its side, and are stopped when they cross", () => {
    const two = (left: number, right: number) => arrows(put(put({ ...EMPTY, place: "one_two" }, "car_blue", { x: 260, y: 640, state: left }), "car_red", { x: 340, y: 640, state: right }), "white");
    for (const [l, r] of [[2, 0], [2, 1], [0, 1], [0, 0]]) expect(run(two(l, r)).done).toBe(true);
    expect(orderOf(two(0, 2)).unclear.join()).toContain("מאותו כביש");
  });
  it("every mix in the one-way junctions ends without two cars on top of each other", () => {
    const from: Record<string, [number, number, number][]> = {
      two_one: [[340, 640, 0], [260, 80, 180], [540, 335, 270], [540, 415, 270]], one_two: [[260, 640, 0], [340, 640, 0], [540, 335, 270], [60, 415, 90]], one_one: [[260, 640, 0], [340, 640, 0], [540, 335, 270], [540, 415, 270]], two_left: [[260, 640, 0], [340, 640, 0], [540, 335, 270], [540, 415, 270]],
    };
    const bad: string[] = [];
    for (const place of ["two_one", "one_two", "one_one", "two_left"] as const) for (let n = 0; n < 256; n++) {
      let b: Board = { ...EMPTY, place };
      from[place].forEach(([x, y, angle], i) => { const state = Math.floor(n / 4 ** i) % 4; if (state < 3) b = put(b, CARS[i], { x, y, angle, state }); });
      b = arrows(b, "white");
      const order = orderOf(b), name = `${place} ${b.items.map((i) => `${i.x},${i.y}:${i.state}`).join(" ")}`;
      if (order.unclear.length) continue;
      let m = ready(b), t = 0;
      for (; t < 60 && !m.every((x) => x.done); t += 1 / 20) {
        m = forward(m, 1 / 20, t, [], order.gate);
        if (m.some((a, i) => m.slice(i + 1).some((c) => !a.done && !c.done && Math.hypot(a.x - c.x, a.y - c.y) < 38))) { bad.push(`meet: ${name} at ${t.toFixed(1)}`); break; }
      }
      if (t >= 60) bad.push(`never ends: ${name}`);
    }
    expect(bad).toEqual([]);
  }, 60_000);
});

describe("a roundabout of two lanes", () => {
  // Every road has a right lane and a left lane.
  const LANES = [[381, 655, 0], [327, 655, 0], [219, 95, 180], [273, 95, 180], [555, 294, 270], [555, 348, 270], [45, 456, 90], [45, 402, 90]] as const;
  /** Cars by lane, and where they go: 0 straight, 1 right, 2 left, 3 a U turn. */
  const cars = (list: [number, number][]) => {
    let b: Board = { ...EMPTY, place: "ring_two" };
    for (const [lane, goes] of list) {
      const [x, y, angle] = LANES[lane];
      b = put(b, CARS[lane % 4], { x, y, angle, state: goes % 3 });
      b = goes === 3 ? uTurn(b, b.items.at(-1)!, "white") : arrows(b, "white");
    }
    return b;
  };
  /** What went wrong, or null. */
  const drive = (b: Board) => {
    const order = orderOf(b);
    if (order.unclear.length) return `unclear ${order.unclear}`;
    let m = ready(b), t = 0;
    for (; t < 90 && !m.every((x) => x.done); t += 1 / 20) {
      m = forward(m, 1 / 20, t, [], order.gate);
      for (const [i, a] of m.entries()) for (const c of m.slice(i + 1)) if (!a.done && !c.done && Math.hypot(a.x - c.x, a.y - c.y) < 38) return `meet at ${t.toFixed(1)}`;
    }
    return t < 90 ? null : "never ends";
  };
  it("right and straight in the outer lane, left and a U turn in the inner one", () => {
    for (const lane of LANES.keys()) for (const goes of lane % 2 ? [2, 3] : [0, 1]) {
      const b = cars([[lane, goes]]), name = `${lane} ${goes}`, way = (LANES[lane][2] + [0, 90, 270, 180][goes]) % 360, [r] = routesOf(b), [x, y] = r.points.at(-1)!;
      expect({ 0: y < 120, 90: x > 480, 180: y > 630, 270: x < 120 }[way], name).toBe(true);
      const nearest = Math.min(...r.points.map(([a, c]) => Math.hypot(a - 300, c - 375)));
      if (lane % 2) expect(nearest, name).toBeLessThan(125); else expect(nearest, name).toBeGreaterThan(150);
      expect(nearest, name).toBeGreaterThan(105); // not over the island
      expect(orderOf(b).teach(1).join(), name).toContain(lane % 2 ? "יוצאים לנתיב השמאלי, וחוזרים לימני כשהוא פנוי" : "מהנתיב הימני");
      expect(orderOf(b).notes, name).toEqual([]);
      expect(ready(b)[0].signals.at(-1)?.side, name).toBe(1); // right, before the way out
      expect(drive(b), name).toBeNull();
    }
  });
  it("the wrong lane is said, and not as a law", () => {
    for (const wrong of [[0, 2], [0, 3], [1, 0], [1, 1]] as [number, number][]) {
      const said = orderOf(cars([wrong])).teach(1).join();
      expect(said, String(wrong)).toContain("מהנתיב הלא נכון");
      expect(said).toContain("הנהיגה הנכונה");
    }
    expect(orderOf(cars([[0, 2], [1, 0]])).unclear.join()).toContain("מאותו כביש");
    expect(orderOf(cars([[0, 0], [1, 2]])).unclear).toEqual([]);
  });
  it("a U turn takes the place of the arrow it had", () => {
    const b = cars([[1, 2]]);
    expect(uTurn(b, b.items[0], "red").strokes).toHaveLength(1);
  });
  it("many mixes of eight cars end, without two on top of each other", () => {
    const bad: string[] = [];
    for (let n = 1; n < 3 ** 8; n += 8) {
      const list = LANES.flatMap((_, lane): [number, number][] => { const k = Math.floor(n / 3 ** lane) % 3; return k < 2 ? [[lane, lane % 2 ? k + 2 : k]] : []; });
      const said = drive(cars(list));
      if (said) bad.push(`${list.join(" ")}: ${said}`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
  it("two from different roads never meet, also from the wrong lane", () => {
    const bad: string[] = [];
    for (let a = 0; a < 32; a++) for (let c = a + 1; c < 32; c++) {
      const list: [number, number][] = [[a >> 2, a % 4], [c >> 2, c % 4]];
      if (a >> 3 === c >> 3) continue;
      const said = drive(cars(list));
      if (said) bad.push(`${list.join(" ")}: ${said}`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
});
