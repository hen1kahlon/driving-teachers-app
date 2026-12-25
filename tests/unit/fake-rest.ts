import { createClient } from "@supabase/supabase-js";

export type FakeRow = Record<string, unknown> & { id: string | number };

/**
 * The real Supabase client in front of a small in-memory table that behaves like the live API where it matters:
 *  - a read never returns more than `maxRows` rows, and does not say that rows were left out;
 *  - a `limit` on an update is ignored (PostgREST 13 and later): every row that matches the filters changes.
 */
export function fakeRest(rows: FakeRow[], opts: { maxRows?: number; onRequest?: (method: string, n: number) => void; fail?: (method: string) => boolean } = {}) {
  const maxRows = opts.maxRows ?? 1000;
  const requests: { method: string; url: URL }[] = [];
  const rpcs: { name: string; args: unknown }[] = [];

  const matches = (row: FakeRow, q: URLSearchParams) =>
    [...q.entries()].every(([col, cond]) => {
      if (["select", "order", "limit", "offset", "columns"].includes(col)) return true;
      const dot = cond.indexOf(".");
      const op = cond.slice(0, dot), value = cond.slice(dot + 1);
      const cell = row[col];
      if (op === "eq") return String(cell) === value;
      if (op === "in") return value.slice(1, -1).split(",").includes(String(cell));
      if (op === "lt") return String(cell) < value;
      if (op === "is" && value === "null") return cell === null || cell === undefined;
      if (op === "gt") return typeof cell === "number" ? cell > Number(value) : String(cell) > value;
      throw new Error(`filter not supported in the fake: ${col}=${cond}`);
    });

  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const method = init?.method ?? "GET";
    requests.push({ method, url });
    opts.onRequest?.(method, requests.length);
    if (opts.fail?.(method)) return Response.json({ message: "down", code: "XX000" }, { status: 500 });

    const rpc = /\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
    if (rpc) { rpcs.push({ name: rpc, args: JSON.parse(String(init?.body)) }); return Response.json(true); }

    let hit = rows.filter((r) => matches(r, url.searchParams));
    if (method === "PATCH") {
      const patch = JSON.parse(String(init?.body)) as Record<string, unknown>;
      hit.forEach((r) => Object.assign(r, patch));
      return Response.json(hit);
    }
    const total = hit.length;
    for (const key of (url.searchParams.get("order") ?? "").split(",").filter(Boolean).reverse()) {
      const col = key.split(".")[0];
      hit = hit.toSorted((a, b) => (a[col] === b[col] ? 0 : (a[col] as string) < (b[col] as string) ? -1 : 1));
    }
    hit = hit.slice(0, Math.min(Number(url.searchParams.get("limit") ?? Infinity), maxRows));
    return Response.json(hit, { status: hit.length < total ? 206 : 200, headers: { "content-range": `0-${Math.max(0, hit.length - 1)}/${total}` } });
  };

  const db = createClient("http://fake.test", "key", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch } });
  return { db, requests, rpcs };
}
