import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { encryptWithKey, generateDataKey } from "@/lib/crypto/envelope";
import { allowEmails, anon, deleteUsers, service, signUp, testEmail, totp } from "./helpers";

// Canary values: invented personal data that must never show up where it should not.
const CANARY_ID = "000000026";
const CANARY_ACCOUNTANT = "canary.accountant@example.com";

let t1: { client: SupabaseClient; id: string };
let t2: { client: SupabaseClient; id: string };
let admin: { client: SupabaseClient; id: string };
const created: string[] = [];

async function insertProfile(t: { client: SupabaseClient; id: string }, name: string) {
  const key = generateDataKey();
  return t.client.from("teacher_profiles").insert({
    user_id: t.id,
    full_name: name,
    phone: "0501234567",
    software: "adi_mobile",
    national_id_enc: encryptWithKey(key, CANARY_ID, { teacherId: t.id, field: "national_id" }),
    accountant_email_enc: encryptWithKey(key, CANARY_ACCOUNTANT, { teacherId: t.id, field: "accountant_email" }),
  });
}

beforeAll(async () => {
  const e1 = testEmail("t1"), e2 = testEmail("t2"), ea = testEmail("admin");
  await allowEmails([e1, e2, ea]);
  t1 = await signUp(e1);
  t2 = await signUp(e2);
  admin = await signUp(ea);
  created.push(t1.id, t2.id, admin.id);
  expect((await insertProfile(t1, "מורה ראשון")).error).toBeNull();
  expect((await insertProfile(t2, "מורה שני")).error).toBeNull();
});

afterAll(async () => {
  await deleteUsers(created);
});

describe("launch gate", () => {
  it("refuses sign-up of an email that is not on the test allowlist while gates are closed", async () => {
    const { error } = await anon().auth.signUp({ email: testEmail("stranger"), password: "Passw0rd!x" });
    expect(error).not.toBeNull();
  });

  it("all open tasks are listed and not done", async () => {
    const { data } = await service().from("launch_gates").select("id, done").order("id");
    expect(data).toEqual([
      { id: "admin_alert_email", done: false },
      { id: "anthropic_zdr", done: false },
      { id: "kms_tel_aviv", done: false },
      { id: "lawyer_review", done: false },
    ]);
    const { data: open } = await anon().rpc("real_teachers_open");
    expect(open).toBe(false);
  });

  it("teachers cannot read or change launch gates", async () => {
    const { data } = await t1.client.from("launch_gates").select("*");
    expect(data).toEqual([]);
    await t1.client.from("launch_gates").update({ done: true }).eq("id", "kms_tel_aviv");
    const { data: after } = await service().from("launch_gates").select("done").eq("id", "kms_tel_aviv").single();
    expect(after!.done).toBe(false);
  });
});

describe("new account", () => {
  it("gets the teacher role and a 30-day trial, with no card", async () => {
    const { data: role } = await t1.client.from("user_roles").select("role").single();
    expect(role!.role).toBe("teacher");
    const { data: sub } = await t1.client.from("subscriptions").select("*").single();
    expect(sub!.status).toBe("trial");
    const days = (new Date(sub!.trial_ends_at).getTime() - new Date(sub!.trial_started_at).getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(30);
  });

  it("teacher cannot extend their own trial or make themselves admin", async () => {
    await t1.client.from("subscriptions").update({ trial_ends_at: "2099-01-01" }).eq("user_id", t1.id);
    await t1.client.from("user_roles").update({ role: "admin" }).eq("user_id", t1.id);
    const { data: sub } = await service().from("subscriptions").select("trial_ends_at").eq("user_id", t1.id).single();
    const { data: role } = await service().from("user_roles").select("role").eq("user_id", t1.id).single();
    expect(sub!.trial_ends_at.startsWith("2099")).toBe(false);
    expect(role!.role).toBe("teacher");
  });
});

describe("isolation between teachers", () => {
  it("a teacher sees only their own profile", async () => {
    const { data } = await t1.client.from("teacher_profiles").select("user_id");
    expect(data!.map((r) => r.user_id)).toEqual([t1.id]);
  });

  it("a teacher cannot change another teacher's profile", async () => {
    await t2.client.from("teacher_profiles").update({ full_name: "פריצה" }).eq("user_id", t1.id);
    const { data } = await service().from("teacher_profiles").select("full_name").eq("user_id", t1.id).single();
    expect(data!.full_name).toBe("מורה ראשון");
  });

  it("a teacher cannot create a profile for someone else", async () => {
    const { error } = await t2.client.from("teacher_profiles").insert({
      user_id: t1.id, full_name: "x x", phone: "0501234567", software: "none", national_id_enc: "v1:a:b:c",
    });
    expect(error).not.toBeNull();
  });

  it("a teacher cannot see anyone's subscription, role or audit trail but their own", async () => {
    const subs = await t1.client.from("subscriptions").select("user_id");
    const roles = await t1.client.from("user_roles").select("user_id");
    const audit = await t1.client.from("audit_log").select("teacher_id");
    for (const r of [...subs.data!, ...roles.data!]) expect(r.user_id).toBe(t1.id);
    for (const r of audit.data!) expect(r.teacher_id).toBe(t1.id);
  });

  it("nobody but the server can read wrapped encryption keys", async () => {
    const { data } = await t1.client.from("teacher_keys").select("*");
    expect(data).toEqual([]);
  });

  it("sensitive fields are stored encrypted, never as plain text", async () => {
    const { data } = await service().from("teacher_profiles").select("*").eq("user_id", t1.id).single();
    const raw = JSON.stringify(data);
    expect(raw).not.toContain(CANARY_ID);
    expect(raw).not.toContain(CANARY_ACCOUNTANT);
  });

  it("the database refuses a plain-text national id", async () => {
    const { error } = await t1.client.from("teacher_profiles").update({ national_id_enc: CANARY_ID }).eq("user_id", t1.id);
    expect(error).not.toBeNull();
  });
});

describe("business details", () => {
  const enc = "v1:a:b:c";
  const full = {
    business_type: "company", owner_id_enc: enc, business_name_enc: enc, business_street_enc: enc, business_city_enc: enc,
    business_opened_on: "2020-01-15", vat_period_months: 2, vat_detailed: "unknown", advance_method: "none", books_basis: "cash",
    teaching_vehicles: 1, teaching_motorcycles: 0, has_employees: false, filing_access: "smart_card",
    business_confirmed_at: "2026-12-25T10:00:00Z",
  };
  const save = (row: Record<string, unknown>) => t1.client.from("teacher_profiles").update(row).eq("user_id", t1.id);

  it("are refused when a required one is missing, and saved when all are there", async () => {
    expect((await save({ ...full, owner_id_enc: null })).error).not.toBeNull();
    expect((await save({ ...full, vat_period_months: null })).error).not.toBeNull();
    expect((await save({ ...full, teaching_vehicles: 0 })).error).not.toBeNull();
    expect((await save(full)).error).toBeNull();
  });

  it("accept only a licensed dealer or a company", async () => {
    expect((await save({ business_type: "exempt_dealer" })).error).not.toBeNull();
  });

  it("refuse plain text in the encrypted columns", async () => {
    for (const col of ["owner_id_enc", "business_name_enc", "business_street_enc", "business_city_enc", "business_zip_enc", "tax_file_enc"]) {
      expect((await save({ [col]: "plain text" })).error, col).not.toBeNull();
    }
  });

  it("keep the advance rate together with its method", async () => {
    expect((await save({ advance_method: "rate" })).error).not.toBeNull();
    expect((await save({ advance_method: "none", advance_rate: 3 })).error).not.toBeNull();
    expect((await save({ advance_method: "rate", advance_rate: 3.5, advance_period_months: 2 })).error).toBeNull();
  });

  it("cannot be read or changed by another teacher or by the admin", async () => {
    for (const other of [t2, admin]) {
      const { data } = await other.client.from("teacher_profiles").select("business_type, owner_id_enc").eq("user_id", t1.id);
      expect(data).toEqual([]);
    }
    await t2.client.from("teacher_profiles").update({ alpha_vat_included_at: new Date().toISOString() }).eq("user_id", t1.id);
    expect((await service().from("teacher_profiles").select("alpha_vat_included_at").eq("user_id", t1.id).single()).data!.alpha_vat_included_at).toBeNull();
    expect((await t1.client.from("teacher_profiles").update({ alpha_vat_included_at: new Date().toISOString() }).eq("user_id", t1.id).select("alpha_vat_included_at").single()).data!.alpha_vat_included_at).not.toBeNull();
    await t2.client.from("teacher_profiles").update({ vat_period_months: 1 }).eq("user_id", t1.id);
    const { data } = await service().from("teacher_profiles").select("vat_period_months").eq("user_id", t1.id).single();
    expect(data!.vat_period_months).toBe(2);
  });
});

describe("driving schools", () => {
  it("teachers cannot insert schools directly", async () => {
    const { error } = await t1.client.from("schools").insert({ name: "ישיר", source: "teacher" });
    expect(error).not.toBeNull();
  });

  it("'didn't find my school' reuses an existing school with a similar name", async () => {
    const { data: seed } = await t1.client.from("schools").select("id").eq("name", "אקספרס לדוגמה").single();
    const { data } = await t1.client
      .rpc("add_school", { p_name: 'בית ספר לנהיגה "אקספרס לדוגמה"', p_city: "ירושלים" })
      .single<{ id: string; name: string; existed: boolean }>();
    expect(data!.id).toBe(seed!.id);
    expect(data!.existed).toBe(true);
    expect(data!.name).toBe("אקספרס לדוגמה");
  });

  it("a new school is pending and visible only to the teacher who added it", async () => {
    const { data: added } = await t1.client
      .rpc("add_school", { p_name: "בית ספר חדש מומצא", p_city: "עפולה" })
      .single<{ id: string; existed: boolean }>();
    expect(added!.existed).toBe(false);
    const id = added!.id;
    const mine = await t1.client.from("schools").select("id, status").eq("id", id).single();
    expect(mine.data!.status).toBe("pending");
    const theirs = await t2.client.from("schools").select("id").eq("id", id);
    expect(theirs.data).toEqual([]);
    await service().from("schools").delete().eq("id", id);
  });
});

describe("audit log", () => {
  it("cannot be changed or deleted, not even by the server", async () => {
    const svc = service();
    const del = await svc.from("audit_log").delete().eq("teacher_id", t1.id);
    const upd = await svc.from("audit_log").update({ action: "x" }).eq("teacher_id", t1.id);
    expect(del.error).not.toBeNull();
    expect(upd.error).not.toBeNull();
    const { data } = await t1.client.from("audit_log").select("action");
    expect(data!.map((r) => r.action)).toContain("account.created");
  });
});

describe("admin", () => {
  it("a teacher cannot call admin functions", async () => {
    const { error } = await t1.client.rpc("admin_list_teachers");
    expect(error).not.toBeNull();
  });

  it("an admin without two-factor cannot call admin functions", async () => {
    await service().from("user_roles").update({ role: "admin" }).eq("user_id", admin.id);
    const { error } = await admin.client.rpc("admin_list_teachers");
    expect(error).not.toBeNull();
  });

  it("an admin with two-factor sees operational data only, never ids or accountant details", async () => {
    const { data: enroll, error: enrollErr } = await admin.client.auth.mfa.enroll({ factorType: "totp" });
    expect(enrollErr).toBeNull();
    const { error: verifyErr } = await admin.client.auth.mfa.challengeAndVerify({
      factorId: enroll!.id,
      code: totp(enroll!.totp.secret),
    });
    expect(verifyErr).toBeNull();

    const { data, error } = await admin.client.rpc("admin_list_teachers");
    expect(error).toBeNull();
    const row = (data as Record<string, unknown>[]).find((r) => r.user_id === t1.id)!;
    expect(Object.keys(row).sort()).toEqual(
      ["email", "full_name", "last_sign_in_at", "school_name", "signed_up_at", "software", "subscription_status", "trial_ends_at", "user_id"],
    );
    const raw = JSON.stringify(data);
    expect(raw).not.toContain(CANARY_ID);
    expect(raw).not.toContain(CANARY_ACCOUNTANT);
    expect(raw).not.toContain("v1:");

    // Even a two-factor admin cannot read teacher profiles directly.
    const direct = await admin.client.from("teacher_profiles").select("*").eq("user_id", t1.id);
    expect(direct.data).toEqual([]);
  });
});
