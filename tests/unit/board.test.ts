import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { add, change, draw, EDGES, EMPTY, headOf, inside, layered, MAX_ITEMS, placeAt, PLACES, read, remove, resized, routesOf, SIGNS, snapped, statesOf, turned, type Place } from "../../src/lib/board/board";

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
    expect(read(JSON.stringify(mixed))).toEqual({ place: "tee", items: [{ id: 2, what: "light", x: 15, y: 705, angle: 0, size: 2, state: 0 }], strokes: [] });
    expect(statesOf("sign_302")).toBe(1);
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
    const b = arrow([[340, 600], [340, 420], [360, 415], [560, 415]]), [r] = routesOf(b), at = (t: number) => placeAt(r, b.items[0], t);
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
    expect(placeAt(routesOf(b)[0], b.items[0], 1)).toMatchObject({ x: 340, y: 705, angle: 0 });
    const walk = draw(change(add(EMPTY, "person"), 1, { x: 300, y: 300 }), { color: "red", arrow: true, points: [[300, 320], [300, 500]] });
    expect(routesOf(walk)[0].back).toBe(false);
    expect(Math.abs(placeAt(routesOf(walk)[0], walk.items[0], 1).angle)).toBeCloseTo(180, 0);
  });
  it("needs an arrow that starts at a vehicle, and the last arrow counts", () => {
    expect(routesOf(arrow([[100, 100], [200, 100]]))).toEqual([]);
    expect(routesOf(draw(car, { color: "red", arrow: false, points: [[340, 600], [340, 300]] }))).toEqual([]);
    expect(routesOf(draw(add(EMPTY, "light"), { color: "red", arrow: true, points: [[442, 530], [300, 300]] }))).toEqual([]);
    const two = draw(arrow([[340, 600], [340, 100]]), { color: "red", arrow: true, points: [[340, 600], [340, 300]] });
    expect(routesOf(two)).toHaveLength(1);
    expect(routesOf(two)[0].points.at(-1)).toEqual([340, 300]);
  });
});
