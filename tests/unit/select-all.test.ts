import { describe, expect, it } from "vitest";
import { selectAll } from "@/lib/supabase/select-all";
import { fakeRest, type FakeRow } from "./fake-rest";

const lines = (n: number): FakeRow[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, amount: "10.00", counted: true }));
const read = (db: ReturnType<typeof fakeRest>["db"]) =>
  selectAll<{ amount: string }>(() => db.from("income_lines").select("id, amount", { count: "exact" }).eq("counted", true));

describe("reading every row, past the 1,000 row limit of the API", () => {
  it("the API itself stops at 1,000 even when more are asked for (this is what went wrong)", async () => {
    const { db } = fakeRest(lines(2350));
    const { data, error } = await db.from("income_lines").select("id, amount").limit(20000);
    expect(error).toBeNull();
    expect(data).toHaveLength(1000);
  });

  it("2,350 rows: all of them, once each, and the sum is complete", async () => {
    const { db, requests } = fakeRest(lines(2350));
    const rows = await read(db);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2350);
    expect(rows).toHaveLength(2350);
    expect(rows.reduce((s, r) => s + Number(r.amount), 0)).toBe(23500);
    expect(requests).toHaveLength(3);
  });

  it("a normal month costs one request, and exactly 1,000 rows also need only one", async () => {
    for (const n of [0, 80, 1000]) {
      const { db, requests } = fakeRest(lines(n));
      expect(await read(db)).toHaveLength(n);
      expect(requests).toHaveLength(1);
    }
  });

  it("works when the server allows fewer rows than we ask for", async () => {
    const { db } = fakeRest(lines(450), { maxRows: 100 });
    expect(await read(db)).toHaveLength(450);
  });

  it("works with text ids (expense pages)", async () => {
    const rows = Array.from({ length: 1500 }, () => ({ id: crypto.randomUUID(), amount: "1", counted: true }));
    const { db } = fakeRest(rows);
    expect(new Set((await read(db)).map((r) => r.id)).size).toBe(1500);
  });

  it("a row deleted between two batches does not hide another row", async () => {
    const rows = lines(1500);
    const { db } = fakeRest(rows, { onRequest: (_m, n) => { if (n === 2) rows.splice(0, 1); } });
    const ids = (await read(db)).map((r) => r.id);
    expect(ids).toContain(1001);
    expect(ids).toHaveLength(1500);
  });

  it("only rows that match the filter", async () => {
    const rows = lines(1200);
    rows[5].counted = false;
    const { db } = fakeRest(rows);
    expect(await read(db)).toHaveLength(1199);
  });

  it("a failure is an error, never a partial total", async () => {
    const { db } = fakeRest(lines(10), { fail: () => true });
    await expect(read(db)).rejects.toThrow("select_failed");
  });
});
