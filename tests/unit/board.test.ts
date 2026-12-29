import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { add, BRAKES, change, draw, EDGES, EMPTY, forward, headOf, inside, layered, MAX_ITEMS, placeAt, PLACES, planOf, read, ready, remove, resized, routesOf, shown, signalsOf, SIGN_GROUPS, SIGNS, signsOf, snapped, STAGE, statesOf, turned, wake, type Board, type Place, type SignGroup } from "../../src/lib/board/board";

describe("drawing board", () => {
  it("every sign has its official picture", () => {
    expect(readdirSync("public/board").sort()).toEqual(Object.keys(SIGNS).map((n) => `${n}.webp`).sort());
  });
  it("new things do not land on each other, and there is a limit", () => {
    let b = EMPTY;
    for (let i = 0; i < 8; i++) b = add(b, "car_blue");
    for (const p of b.items) for (const q of b.items) if (p.id !== q.id) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(45);
    for (let i = 0; i < 60; i++) b = add(b, "sign_302");
    expect(b.items).toHaveLength(MAX_ITEMS);
    expect(new Set(b.items.map((i) => i.id)).size).toBe(MAX_ITEMS);
  });
  it("a car faces the way its lane drives", () => {
    let b = EMPTY;
    for (let i = 0; i < 8; i++) b = add(b, "car_red");
    for (const c of b.items) {
      if (c.angle === 0) expect(c.x).toBeGreaterThan(300); // up: the right half
      if (c.angle === 180) expect(c.x).toBeLessThan(300);
      if (c.angle === 90) expect(c.y).toBeGreaterThan(375); // to the right: the lower half
      if (c.angle === 270) expect(c.y).toBeLessThan(375);
    }
  });
  it("turns, resizes and stays on the board", () => {
    expect([turned(350, 45), turned(0, -45), turned(359.7, 0)]).toEqual([35, 315, 0]);
    expect([resized(2, 0.2), resized(0.6, -0.2), resized(1, 0.2)]).toEqual([2, 0.6, 1.2]);
    expect(inside(-50, 9999)).toEqual({ x: 15, y: 705 });
  });
  it("draws, removes, and does not make an arrow from a touch", () => {
    const line = { color: "red" as const, arrow: true, points: [[10, 10], [100, 10]] as [number, number][] };
    const b = draw(add(EMPTY, "light"), line);
    expect(b.strokes).toHaveLength(1);
    expect(b.strokes[0].id).not.toBe(b.items[0].id);
    expect(remove(b, b.strokes[0].id)).toMatchObject({ strokes: [], items: [{ what: "light" }] });
    expect(draw(EMPTY, { ...line, points: [[10, 10], [14, 10]] })).toBe(EMPTY);
    expect(headOf([[10, 10], [100, 10]])).toMatch(/L100 10L/);
  });
  it("reads back what it kept, and leaves out what is not right", () => {
    const b = draw(change(add(add(EMPTY, "bus"), "sign_301"), 1, { angle: 90, state: 2 }), { color: "blue", arrow: false, points: [[1, 2], [30, 40]] });
    expect(read(JSON.stringify(b))).toEqual(b);
    for (const bad of [null, "", "{", "null", "[]", '{"items":5,"strokes":"x","place":"moon"}']) expect(read(bad)).toEqual(EMPTY);
    const mixed = { place: "tee", items: [null, { id: 1, what: "sign_toString", x: 1, y: 1, angle: 0, size: 1, state: 0 }, { id: 2, what: "light", x: -9, y: 1e9, angle: 720, size: 50, state: 7 }, { id: 2, what: "bus", x: 1, y: 1, angle: 0, size: 1, state: 0 }], strokes: [{ id: 3, color: "url(x)", points: [[1, 1]] }] };
    expect(read(JSON.stringify(mixed))).toEqual({ place: "tee", items: [{ id: 2, what: "light", x: 15, y: 705, angle: 0, size: 2, state: 7 }], strokes: [] });
    expect(statesOf("sign_302")).toBe(1);
  });
  it("every sign is in one group, with a name of its own", () => {
    const all = (Object.keys(SIGN_GROUPS) as SignGroup[]).flatMap((g) => signsOf(g));
    expect(all.map(([n]) => n).sort()).toEqual(Object.keys(SIGNS).sort());
    expect(new Set(all.map(([, name]) => name)).size).toBe(all.length);
    expect(signsOf("4").map(([n]) => n)).toContain("402");
  });
  it("signs stand next to the road and face the drivers on their right side", () => {
    for (const place of Object.keys(PLACES) as Place[]) {
      let b = { ...EMPTY, place };
      for (let i = 0; i < 12; i++) b = add(b, "sign_302");
      const { x: [l, r] } = EDGES[place];
      for (const s of b.items) {
        expect(s.x < l || s.x > r).toBe(true);
        if (place === "highway") expect(s.angle).toBe(0); // everybody goes one way
        else if (s.angle === 0) expect(s.x).toBeGreaterThan(r);
        if (s.angle === 180) expect(s.x).toBeLessThan(l);
      }
    }
  });
  it("a kerb holds on to the edge of the road, and lies under the cars", () => {
    const b = add(add(EMPTY, "car_blue"), "kerb_blue"), kerb = b.items[1];
    expect(kerb.x).toBe(EDGES.junction.x[1] + 12);
    expect(snapped(b, kerb, { x: 400, y: 300 })).toEqual({ x: 392, y: 300 });
    expect(snapped(b, kerb, { x: 450, y: 300 })).toEqual({ x: 450, y: 300 });
    expect(snapped(b, { ...kerb, angle: 90 }, { x: 80, y: 470 })).toEqual({ x: 80, y: 467 });
    expect(snapped(b, b.items[0], { x: 385, y: 300 })).toEqual({ x: 385, y: 300 });
    expect(layered(b.items).map((i) => i.what)).toEqual(["kerb_blue", "car_blue"]);
  });
});

describe("driving along an arrow", () => {
  const car = add(EMPTY, "car_blue"); // 340, 640, facing up
  const arrow = (points: [number, number][]) => draw(car, { color: "red", arrow: true, points });
  it("turns right with the arrow and faces the way it goes", () => {
    const b = arrow([[340, 600], [340, 420], [360, 415], [560, 415]]), [r] = routesOf(b), at = (t: number) => placeAt(r, b.items[0], t * r.length);
    expect(at(0)).toEqual({ x: 340, y: 640, angle: 0 });
    expect(at(1)).toMatchObject({ x: 560, y: 415 });
    expect(at(1).angle).toBeCloseTo(90, 0);
    expect(Math.abs(at(0.25).angle)).toBeLessThan(3);
    let last = at(0);
    for (let t = 0.01; t <= 1; t += 0.01) { // no jumps
      const p = at(t);
      expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(12);
      expect(Math.abs(p.angle - last.angle)).toBeLessThan(15);
      last = p;
    }
  });
  it("an arrow backwards is reverse, and only for a car", () => {
    const b = arrow([[340, 690], [340, 705]]);
    expect(routesOf(b)[0].back).toBe(true);
    expect(placeAt(routesOf(b)[0], b.items[0], 999)).toMatchObject({ x: 340, y: 705, angle: 0 });
    const walk = draw(change(add(EMPTY, "person"), 1, { x: 300, y: 300 }), { color: "red", arrow: true, points: [[300, 320], [300, 500]] });
    expect(routesOf(walk)[0].back).toBe(false);
    expect(Math.abs(placeAt(routesOf(walk)[0], walk.items[0], 999).angle)).toBeCloseTo(180, 0);
  });
  it("needs an arrow that starts at a vehicle, and the last arrow counts", () => {
    expect(routesOf(arrow([[100, 100], [200, 100]]))).toEqual([]);
    expect(routesOf(draw(car, { color: "red", arrow: false, points: [[340, 600], [340, 300]] }))).toEqual([]);
    expect(routesOf(draw(add(EMPTY, "light"), { color: "red", arrow: true, points: [[442, 530], [300, 300]] }))).toEqual([]);
    const two = draw(arrow([[340, 600], [340, 100]]), { color: "red", arrow: true, points: [[340, 600], [340, 300]] });
    expect(routesOf(two)).toHaveLength(1);
    expect(routesOf(two)[0].points.at(-1)).toEqual([340, 300]);
  });
  const sides = (points: [number, number][], place: Place = "junction") => { const b = arrow(points), [r] = routesOf(b); return signalsOf(r, b.items[0], place).map((s) => s.side); };
  it("signals to the side of the turn, before it", () => {
    expect(sides([[340, 600], [340, 420], [360, 415], [560, 415]])).toEqual([1]); // right
    expect(sides([[340, 600], [340, 380], [320, 345], [280, 335], [60, 335]])).toEqual([2]); // left
    expect(sides([[340, 600], [340, 380], [320, 345], [280, 345], [262, 380], [260, 600]])).toEqual([2]); // a U turn
    expect(sides([[340, 600], [341, 400], [339, 200], [340, 60]])).toEqual([]);
    expect(sides([[340, 600], [340, 480], [410, 360], [410, 100]], "lanes")).toEqual([1]); // another lane
    expect(sides([[340, 580], [380, 500], [425, 450], [425, 330], [380, 270], [340, 200], [340, 60]], "roundabout")).toEqual([1]); // only the way out
    const b = arrow([[340, 600], [340, 420], [360, 415], [560, 415]]), [r] = routesOf(b), [s] = signalsOf(r, b.items[0], "junction");
    expect(placeAt(r, b.items[0], s.from).y).toBeGreaterThan(550);
  });
  /** Runs the example from a second of the clock. */
  const run = (b: Board, from: number, seconds: number) => {
    let m = ready(b);
    for (let t = 0; t < seconds; t += 0.02) m = forward(m, 0.02, from + t, planOf(b));
    return m;
  };
  it("stops at the line when the light is red, and goes at green", () => {
    const b = add(arrow([[340, 600], [340, 100]]), "light"); // green from second 2 to 9, and again from 28
    const [red] = run(b, 13, 12);
    expect(red.y - 41).toBeGreaterThan(497); // the front is before the line
    expect(red.y - 41).toBeLessThan(510);
    expect(red).toMatchObject({ v: 0, held: false, state: BRAKES });
    expect(run(b, 13, 25)[0].done).toBe(true);
    expect(run(b, 2, 8)[0].done).toBe(true);
    const chosen = change(b, b.items[1].id, { state: 0 });
    expect(run(chosen, 2, 60)[0]).toMatchObject({ done: false, held: true });
    expect(run(change(b, b.items[1].id, { angle: 180 }), 13, 10)[0].done).toBe(true); // a light for the others
  });
  it("cars wait behind each other, and do not wait for a parked car", () => {
    let b = add(add(EMPTY, "car_blue"), "car_red");
    for (const y of [600, 500]) b = draw(b, { color: "red", arrow: true, points: [[340, y], [340, y - 440]] });
    expect(ready(b).map((m) => m.start.id)).toEqual([1, 2]); // an arrow from the front of the back car is not of the other one
    const [back, front] = run(add(b, "light"), 13, 12);
    expect(back.y - front.y).toBeGreaterThan(80);
    expect(run(draw(add(add(EMPTY, "car_blue"), "car_red"), { color: "red", arrow: true, points: [[340, 600], [340, 100]] }), 0, 15)[0].done).toBe(true);
  });
  it("a person waits on the pavement for the green figure", () => {
    let b = change(add({ ...EMPTY, place: "crosswalk" }, "person"), 1, { x: 180, y: 355 });
    b = draw(b, { color: "red", arrow: true, points: [[200, 355], [430, 355]] });
    b = change(add(b, "walk_light"), 3, { angle: 90 }); // green for the first 7 seconds of 26
    const [m] = run(b, 8, 15);
    expect(m.x).toBeLessThan(EDGES.crosswalk.x[0]);
    expect(m.x).toBeGreaterThan(185);
    expect(run(b, 8, 28)[0].done).toBe(true);
  });
});

describe("traffic lights", () => {
  const lights = (place: Place, angles: number[], walk = false, points?: [number, number][]) => {
    let b: Board = add({ ...EMPTY, place }, "car_blue");
    for (const angle of angles) { b = add(b, "light"); b = change(b, b.items.at(-1)!.id, { angle }); }
    if (walk) b = add(b, "walk_light");
    return points ? draw(b, { color: "red", arrow: true, points }) : b;
  };
  const LEFT_TURN: [number, number][] = [[340, 600], [340, 380], [320, 345], [280, 335], [60, 335]];
  const see = (b: Board, what: "light" | "walk_light", state: number, angle: number) => { const plan = planOf(b); return Array.from({ length: STAGE * plan.length }, (_, t) => shown({ what, state, angle }, t, plan)); };
  const changes = (s: number[]) => s.filter((x, i) => x !== s[(i + s.length - 1) % s.length]);
  const count = (list: number[], n: number) => list.filter((x) => x === n).length;
  it("follow the Israeli order and times", () => {
    const b = lights("crosswalk", [0], true), s = see(b, "light", 6, 0);
    expect(changes(s)).toEqual([1, 2, 3, 0]); // red and yellow, green, yellow, red
    expect([count(s, 1), count(s, 3), count(s, 4)]).toEqual([2, 3, 0]);
    const fast = see(b, "light", 7, 0);
    expect(changes(fast)).toEqual([1, 2, 4, 3, 0]);
    expect(count(fast, 4)).toBe(3);
    const walk = see(b, "walk_light", 2, 90);
    expect(new Set(walk)).toEqual(new Set([0, 1]));
    expect(count(walk, 1)).toBeGreaterThanOrEqual(6);
  });
  it("never let two roads go together, or people in front of cars", () => {
    const all = [0, 90, 180, 270], together = lights("junction", all, true), turning = lights("junction", all, true, LEFT_TURN);
    expect(planOf(together)).toEqual([[0, 180], [90, 270], ["walk"]]);
    expect(planOf(turning)).toEqual([[0], [180], [90, 270], ["walk"]]); // the one that turns left does not meet the others
    expect(planOf(lights("road", [0, 180], false))).toEqual([[0, 180], []]);
    for (const b of [together, turning]) {
      const up = see(b, "light", 7, 0), down = see(b, "light", 6, 180), across = see(b, "light", 6, 90), walk = see(b, "walk_light", 2, 90);
      up.forEach((_, t) => {
        expect([up[t], down[t], across[t], walk[t]].filter((x) => x !== 0).length).toBeLessThanOrEqual(b === together && up[t] ? 2 : 1);
        if (up[t] !== 0) expect([across[t], walk[t]]).toEqual([0, 0]);
      });
    }
  });
  it("stay on what the teacher chose, and old boards start to change", () => {
    expect(new Set(see(lights("junction", [0]), "light", 0, 0))).toEqual(new Set([0]));
    const old = change(add(add(EMPTY, "light"), "car_red"), 1, { state: 0 });
    expect(wake(old).items.map((i) => i.state)).toEqual([6, 0]);
  });
});
