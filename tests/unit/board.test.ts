import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { add, change, draw, EMPTY, headOf, inside, MAX_ITEMS, read, remove, resized, SIGNS, statesOf, turned } from "../../src/lib/board/board";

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
    expect(read(JSON.stringify(mixed))).toEqual({ place: "tee", items: [{ id: 2, what: "light", x: 15, y: 705, angle: 0, size: 2, state: 3 }], strokes: [] });
    expect(statesOf("sign_302")).toBe(1);
  });
});
