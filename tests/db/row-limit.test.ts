import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { selectAll } from "@/lib/supabase/select-all";
import { claimNextVideo } from "@/lib/video/queue";
import { allowEmails, deleteUsers, service, signUp, testEmail } from "./helpers";

/** Two limits of the real API that unit tests can only imitate: rows per answer, and `limit` on an update. */
const svc = service();
let t: { client: SupabaseClient; id: string };

beforeAll(async () => {
  const email = testEmail("limits");
  await allowEmails([email]);
  t = await signUp(email);
});
afterAll(async () => { await deleteUsers([t.id]); });

describe("more than 1,000 income lines", () => {
  it("a plain read stops early, selectAll returns every line", async () => {
    const report = await svc.from("income_reports").insert({ teacher_id: t.id, source: "adi_mobile", status: "accepted", file_sha256: "a".repeat(64), file_size: 1 }).select("id").single();
    expect(report.error).toBeNull();
    const rows = Array.from({ length: 1100 }, (_, i) => ({
      report_id: report.data!.id, teacher_id: t.id, source: "adi_mobile", position: i + 1, doc_number: String(i + 1), doc_date: "2026-11-10", customer_name_enc: "v1:a:b:c", amount: "10.00",
    }));
    expect((await svc.from("income_lines").insert(rows)).error).toBeNull();

    const plain = await t.client.from("income_lines").select("id").limit(20000);
    expect(plain.data).toHaveLength(1000);
    const all = await selectAll<{ amount: number }>(() => t.client.from("income_lines").select("id, amount", { count: "exact" }).eq("counted", true));
    expect(all).toHaveLength(1100);
    expect(all.reduce((s, l) => s + Number(l.amount), 0)).toBe(11000);
  });
});

describe("the editing queue", () => {
  it("three videos wait: one is taken, the others keep waiting, and each gets its turn", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const v = await svc.from("videos").insert({ teacher_id: t.id, file_path: `${t.id}/${i}.mp4`, mime_type: "video/mp4", size_bytes: 3, status: "uploaded" }).select("id").single();
      expect(v.error).toBeNull();
      ids.push(v.data!.id);
    }
    const waiting = async () => (await svc.from("videos").select("id").eq("teacher_id", t.id).eq("status", "uploaded")).data!.length;
    const claim = () => claimNextVideo<{ id: string }>(svc, "uploaded", "transcribing", "id");
    expect((await claim())?.id).toBe(ids[0]);
    expect(await waiting()).toBe(2);
    expect((await claim())?.id).toBe(ids[1]);
    expect((await claim())?.id).toBe(ids[2]);
    expect(await waiting()).toBe(0);
  });

  it("two workers at the same moment never get the same video", async () => {
    await svc.from("videos").update({ status: "render_queued" }).eq("teacher_id", t.id);
    const got = await Promise.all([1, 2, 3].map(() => claimNextVideo<{ id: string }>(svc, "render_queued", "rendering", "id")));
    expect(new Set(got.map((v) => v?.id)).size).toBe(3);
  });
});