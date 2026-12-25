/**
 * Supabase returns at most `max_rows` rows per request (1,000 by default), whatever `limit` asks for,
 * and gives no sign that rows were left out. Anything that adds up money must read through this function.
 *
 * It reads batch after batch by id, so rows added or deleted meanwhile do not shift the next batch,
 * and it uses the exact count to know when it is done, whatever the server's limit is.
 * An error is thrown: a total that is missing rows must never be shown as if it were complete.
 *
 * The query must select `id` and ask for the count, and must not set its own order or limit:
 *   selectAll<Row>(() => supabase.from("t").select("id, amount", { count: "exact" }).eq("counted", true))
 */
export async function selectAll<Row>(query: () => Filterable): Promise<(Row & { id: string | number })[]> {
  const all: (Row & { id: string | number })[] = [];
  for (;;) {
    const last = all.at(-1);
    const base = query();
    const { data, count, error } = await (last ? base.gt("id", last.id) : base).order("id").limit(1000);
    if (error) throw new Error("select_failed");
    if (count === null) throw new Error("select_needs_count");
    const rows = (data ?? []) as (Row & { id: string | number })[];
    all.push(...rows);
    if (!rows.length || rows.length >= count) return all;
  }
}

type Result = { data: unknown[] | null; count: number | null; error: unknown };
type Filterable = {
  gt(column: "id", value: unknown): Filterable;
  order(column: "id"): { limit(count: number): PromiseLike<Result> };
};
