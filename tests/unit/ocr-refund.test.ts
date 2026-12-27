import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the teacher's allowance looks like after a page was read, or was not. The real counting is tested in tests/db. */
const s = vi.hoisted(() => ({
  waiting: 1, status: "pending", reserve: 1 as number, storageError: null as unknown, saveError: null as unknown,
  extract: (async () => ({ kind: "declined", model: "m", usage: { inputTokens: 1, outputTokens: 1 } })) as () => Promise<unknown>,
  refunds: [] as unknown[],
  failRead: "" as "" | "teacher_profiles" | "next" | "expense_uploads" | "duplicates" | "count",
  earlier: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/teacher-secrets", () => ({ getOrCreateDataKey: async () => Buffer.alloc(32) }));
vi.mock("@/lib/crypto/envelope", () => ({ decryptBytes: () => new Uint8Array([1]), decryptWithKey: () => "x", encryptWithKey: () => "v1:x" }));
vi.mock("@/lib/expenses/ocr/provider", () => ({ getOcrSetup: () => ({ provider: { name: "m", extract: () => s.extract() } }) }));
vi.mock("@/lib/supabase/server", () => {
  /** Accepts any chain of filters; answers by table and by what the chain asked for. */
  const table = (name: string) => {
    let patch: Record<string, unknown> | null = null, head = false, others = false;
    const answer = () => {
      const reads = name !== "expense_pages" ? name : patch ? "" : head ? "count" : others ? "duplicates" : "next";
      if (reads && reads === s.failRead) return { data: null, count: null, error: { code: "XX000" } };
      if (reads === "duplicates") return { data: s.earlier, error: null };
      if (name === "expense_uploads") return { data: { created_at: "2026-12-01T10:00:00Z", target_month: null }, error: null };
      if (name !== "expense_pages") return { data: null, error: null };
      if (head) return { count: s.status === "pending" ? 1 : 0 };
      if (patch) {
        if ("ocr_at" in patch && s.saveError) return { data: null, error: s.saveError };
        s.status = String(patch.status);
        return { data: { id: "p1" }, error: null };
      }
      return { data: s.status === "pending" ? { id: "p1", status: "pending", processing_started_at: null, image_path: "t1/p1", created_at: "2026-12-01T10:00:00Z", upload_id: "u1" } : null, error: null };
    };
    const chain: Record<string, unknown> = new Proxy({}, {
      get: (_t, key) => {
        if (key === "then") return (ok: (v: unknown) => unknown) => Promise.resolve(answer()).then(ok);
        return (...args: unknown[]) => {
          if (key === "neq") others = true; // only the search for an earlier copy leaves out the page itself
          if (key === "update") patch = args[0] as Record<string, unknown>;
          if (key === "select" && (args[1] as { head?: boolean } | undefined)?.head) head = true;
          return chain;
        };
      },
    });
    return chain;
  };
  return {
    createClient: async () => ({ from: table, rpc: async () => ({ data: s.reserve, error: null }) }),
    createServiceClient: () => ({
      storage: { from: () => ({ download: async () => (s.storageError ? { data: null, error: s.storageError } : { data: new Blob(["x"]), error: null }) }) },
      rpc: async (name: string, args: unknown) => { s.refunds.push([name, args]); return { data: true, error: null }; },
    }),
  };
});

const run = async () => (await import("@/lib/expenses/process")).processPendingPages("t1", { maxPages: 1, realTeachersOpen: false });
const REFUND = [["refund_ocr_page", { p_teacher: "t1" }]];

describe("a page that could not be read is given back to the monthly allowance", () => {
  beforeEach(() => {
    Object.assign(s, { status: "pending", reserve: 1, storageError: null, saveError: null, refunds: [], failRead: "", earlier: [], extract: async () => ({ kind: "declined", model: "m", usage: { inputTokens: 1, outputTokens: 1 } }) });
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  it("the reading service failed", async () => {
    s.extract = async () => { throw new Error("overloaded"); };
    expect(await run()).toMatchObject({ processed: 0, failed: true, remaining: 1 });
    expect(s.refunds).toEqual(REFUND);
    expect(s.status).toBe("pending");
  });

  it("our storage failed", async () => {
    s.storageError = { message: "down" };
    expect(await run()).toMatchObject({ processed: 0, failed: true });
    expect(s.refunds).toEqual(REFUND);
  });

  it("the result could not be saved", async () => {
    s.saveError = { code: "XX000" };
    expect(await run()).toMatchObject({ processed: 0, failed: true });
    expect(s.refunds).toEqual(REFUND);
    expect(s.status).toBe("pending");
  });

  it("a page that was read is counted, also when it is unreadable", async () => {
    expect(await run()).toMatchObject({ processed: 1, failed: false });
    expect(s.status).toBe("unreadable");
    expect(s.refunds).toEqual([]);
  });

  const RECEIPT = {
    readable: true, is_expense_document: true, document_type: "tax_invoice_receipt", vendor_name: "x", vendor_business_id: "514000003", date: "2026-12-01", time: "10:00",
    total_amount: 118, vat_amount: 18, amount_before_vat: 100, invoice_number: "77", allocation_number: null, transaction_number: null, category: "other", vehicle_number: null, customer_business_ids: [],
  };
  const reads = async () => ({ kind: "read", data: RECEIPT, model: "m", usage: { inputTokens: 1, outputTokens: 1 } });
  // The fake decryption answers "x" to every field, so this row is the same vendor and invoice.
  const COPY = { id: "p0", doc_date: "2026-12-01", doc_time: "10:00", total_amount: "118.00", vendor_name_enc: "v", vendor_business_id_enc: "v", invoice_number_enc: "v", transaction_number_enc: null };

  it("a receipt is counted, and its copy waits for the teacher", async () => {
    s.extract = reads;
    await run();
    expect(s.status).toBe("accepted");
    s.status = "pending";
    s.earlier = [COPY];
    await run();
    expect(s.status).toBe("possible_duplicate");
  });

  it.each(["duplicates", "expense_uploads"] as const)("a receipt is not counted when %s could not be read, and is tried again", async (what) => {
    s.extract = reads;
    s.earlier = [COPY];
    s.failRead = what;
    expect(await run()).toMatchObject({ processed: 0, failed: true, remaining: 1 });
    expect(s.status).toBe("pending");
    expect(s.refunds).toEqual(REFUND);
    s.failRead = "";
    await run();
    expect(s.status).toBe("possible_duplicate");
  });

  it.each(["teacher_profiles", "next", "count"] as const)("says that it failed when %s could not be read", async (what) => {
    s.failRead = what;
    expect(await run()).toMatchObject({ failed: true });
  });

  it("nothing was taken when the allowance is used up, so nothing is given back", async () => {
    s.reserve = -1;
    expect(await run()).toMatchObject({ processed: 0, capReached: true });
    expect(s.refunds).toEqual([]);
  });
});
