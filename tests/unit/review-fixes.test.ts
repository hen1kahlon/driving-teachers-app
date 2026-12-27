import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { importedBefore } from "@/lib/income/ingest";
import { parseDate } from "@/lib/income/text";
import { normalizePhone as leadPhone } from "@/lib/leads/rules";
import { israeliPhone } from "@/lib/phone";

type Db = Parameters<typeof importedBefore>[0];

/** A table of document numbers that answers like the real API: at most 1000 rows at a time. */
function table(rows: string[], asked: number[], fail = false) {
  return {
    from: () => {
      let wanted: string[] = [];
      const q = {
        select: () => q, eq: () => q, order: () => q,
        in: (_: string, list: string[]) => { wanted = list; asked.push(list.length); return q; },
        range: async (a: number, b: number) =>
          fail ? { data: null, error: { code: "X" } } : { data: rows.filter((r) => wanted.includes(r)).slice(a, b + 1).slice(0, 1000).map((doc_number) => ({ doc_number })), error: null },
      };
      return q;
    },
  } as unknown as Db;
}

describe("documents that came in an earlier report", () => {
  it("finds all of them in a long report, a part at a time", async () => {
    const numbers = Array.from({ length: 1500 }, (_, i) => String(i)), asked: number[] = [];
    expect((await importedBefore(table(numbers, asked), "t", "adi_mobile", numbers)).size).toBe(1500);
    expect(Math.max(...asked)).toBeLessThanOrEqual(200);
  });
  it("finds one that waits behind a thousand rows of another", async () => {
    expect((await importedBefore(table([...Array(1000).fill("1"), "2"], []), "t", "adi_mobile", ["1", "2"])).has("2")).toBe(true);
  });
  it("stops when the database does not answer, and does not say that nothing came before", async () => {
    await expect(importedBefore(table([], [], true), "t", "adi_mobile", ["1"])).rejects.toThrow("db_failed");
  });
});

it("a day that is not in the month is not a date", () => {
  expect(parseDate("31/02/2026")).toBeNull();
  expect(parseDate("29/02/2026")).toBeNull();
  expect(parseDate("29/02/2028")).toBe("2028-02-29");
  expect(parseDate("31/12/26")).toBe("2026-12-31");
});

it.each([["+972 050-123-4567", "0501234567"], ["+972 (0)50 1234567", "0501234567"], ["00972501234567", "0501234567"], ["03-1234567", "031234567"], ["077-1234567", "0771234567"]])("reads the phone %s", (raw, out) => {
  expect(israeliPhone(raw)).toBe(out);
  expect(leadPhone(raw)).toBe(out);
});
it.each(["000000000", "+1 202 555 0100", "0501234567 שלוחה 5", ""])("refuses the phone %s", (raw) => expect(leadPhone(raw)).toBeNull());
