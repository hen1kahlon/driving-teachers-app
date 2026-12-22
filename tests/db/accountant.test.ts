import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allowEmails, anon, deleteUsers, service, signUp, testEmail } from "./helpers";

let t1: { client: SupabaseClient; id: string };
let t2: { client: SupabaseClient; id: string };
let packageId: string;
const path = (id: string, pkg: string) => `${id}/${pkg}.zip.enc`;

beforeAll(async () => {
  const e1 = testEmail("pkg1"), e2 = testEmail("pkg2");
  await allowEmails([e1, e2]);
  t1 = await signUp(e1);
  t2 = await signUp(e2);
  const { data, error } = await service()
    .from("accountant_packages")
    .insert({ teacher_id: t1.id, period_start: "2026-11-01", period_end: "2026-12-31", file_path: "x", file_size: 10 })
    .select("id")
    .single();
  expect(error).toBeNull();
  packageId = data!.id;
  await service().storage.from("accountant-packages").upload(path(t1.id, packageId), new Blob(["DTA1secret"]));
});

afterAll(async () => {
  await service().storage.from("accountant-packages").remove([path(t1.id, packageId)]);
  await deleteUsers([t1.id, t2.id]);
});

describe("accountant packages", () => {
  it("the teacher reads their own package", async () => {
    const { data } = await t1.client.from("accountant_packages").select("id, status");
    expect(data).toEqual([{ id: packageId, status: "ready" }]);
  });

  it("another teacher sees nothing", async () => {
    expect((await t2.client.from("accountant_packages").select("id")).data).toEqual([]);
  });

  it("a teacher cannot create, change or delete packages by hand", async () => {
    const ins = await t1.client
      .from("accountant_packages")
      .insert({ teacher_id: t1.id, period_start: "2026-09-01", period_end: "2026-10-31", file_path: "y", file_size: 1 });
    expect(ins.error).not.toBeNull();
    await t1.client.from("accountant_packages").update({ status: "sent" }).eq("id", packageId);
    await t1.client.from("accountant_packages").delete().eq("id", packageId);
    const { data } = await service().from("accountant_packages").select("status").eq("id", packageId).single();
    expect(data!.status).toBe("ready");
  });

  it("the stored file is not readable by a teacher or by anyone signed out", async () => {
    expect((await t1.client.storage.from("accountant-packages").download(path(t1.id, packageId))).error).not.toBeNull();
    expect((await anon().storage.from("accountant-packages").download(path(t1.id, packageId))).error).not.toBeNull();
  });

  it("a teacher cannot call the admin counts", async () => {
    expect((await t1.client.rpc("admin_package_stats")).error).not.toBeNull();
  });
});
