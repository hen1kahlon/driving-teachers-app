"use server";

import { israelToday } from "@/lib/accountant/period";
import { runSupportMails } from "@/lib/support/mail";
import { readSettings, SETTING_KEYS } from "@/lib/settings-form";
import { redirect } from "next/navigation";
import { normalizeCode } from "@/lib/support/grant";
import { audit, currentAdmin, hashWithServerKey } from "@/lib/support/service";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";

const MAX_FAILED = 5; // wrong codes per admin per 10 minutes

export async function redeemSupportCode(formData: FormData) {
  const adminId = await currentAdmin();
  if (!adminId) redirect("/admin");
  const svc = createServiceClient();

  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count, error: countErr } = await svc
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("actor_id", adminId)
    .eq("action", "support.redeem.failed")
    .gte("created_at", since);
  if (countErr) redirect("/admin?error=failed"); // the limit on guesses could not be checked
  if ((count ?? 0) >= MAX_FAILED) redirect("/admin?error=locked");

  const code = normalizeCode(String(formData.get("code") ?? ""));
  const { data, error } = code ? await svc.rpc("redeem_support_grant", { p_hash: hashWithServerKey(code), p_admin: adminId }) : { data: null, error: null };
  if (error) redirect("/admin?error=failed"); // our fault, not a wrong code
  const grant = Array.isArray(data) ? data[0] : null;
  if (!grant) {
    await audit("support.redeem.failed", null, adminId, {});
    redirect("/admin?error=code");
  }
  await audit("support.redeemed", grant.teacher_id, adminId, { grant_id: grant.grant_id, scopes: grant.scopes });
  // The alert to the teacher is already queued (same step as the redeem). Try to send it now; the scheduler retries if this fails.
  await runSupportMails().catch(() => undefined);
  redirect(`/admin/support/${grant.grant_id}`);
}

/** The admin ends a session early. */
export async function endSupportSession(formData: FormData) {
  const adminId = await currentAdmin();
  if (!adminId) redirect("/admin");
  const id = String(formData.get("id") ?? "");
  const svc = createServiceClient();
  const { data, error } = await svc
    .from("support_grants")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("redeemed_by", adminId)
    .is("revoked_at", null)
    .select("teacher_id")
    .maybeSingle();
  if (error) redirect("/admin?error=failed");
  if (data) await audit("support.revoked", data.teacher_id, adminId, { grant_id: id, reason: "admin" });
  redirect("/admin?ended=1");
}

// ---------------------------------------------------------------------------
// Account management. The database functions check admin + two-factor again.
// ---------------------------------------------------------------------------

async function adminDb() {
  if (!(await currentAdmin())) redirect("/admin");
  return createClient(); // acts as the signed-in admin, so auth.uid() is recorded in the audit log
}
const uuid = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  return /^[0-9a-f-]{36}$/i.test(s) ? s : null;
};

export async function setSuspended(formData: FormData) {
  const db = await adminDb();
  const id = uuid(formData.get("id"));
  const suspended = formData.get("suspended") === "1";
  if (!id) redirect("/admin?error=input");
  const { error } = await db.rpc("admin_set_suspended", { p_user: id, p_suspended: suspended });
  if (error) redirect("/admin?error=failed");
  // Also stop new sign-ins and token refreshes at the auth layer.
  const { error: banErr } = await createServiceClient().auth.admin.updateUserById(id, { ban_duration: suspended ? "876000h" : "none" });
  revalidatePath("/admin");
  if (banErr) redirect("/admin?error=ban");
  redirect("/admin?saved=1");
}

export async function setSubscription(formData: FormData) {
  const db = await adminDb();
  const id = uuid(formData.get("id"));
  const status = String(formData.get("status") ?? "");
  const ends = String(formData.get("trial_ends") ?? "");
  if (!id || !["trial", "active", "canceled"].includes(status)) redirect("/admin?error=input");
  // The end of that day in Israel: 21:59 UTC in winter, 20:59 in summer.
  const winter = new Date(`${ends}T21:59:59Z`);
  const trialEnds = !/^\d{4}-\d{2}-\d{2}$/.test(ends) || Number.isNaN(winter.getTime()) ? null
    : israelToday(winter) === ends ? winter.toISOString() : new Date(`${ends}T20:59:59Z`).toISOString();
  const { error } = await db.rpc("admin_set_subscription", { p_user: id, p_status: status, p_trial_ends: trialEnds });
  if (error) redirect("/admin?error=failed");
  revalidatePath("/admin");
  redirect("/admin?saved=1");
}

export async function saveSettings(formData: FormData) {
  const db = await adminDb();
  // All the values are checked before the first one is saved, so a mistake in one does not leave half of them changed.
  const values = readSettings((key) => String(formData.get(key) ?? ""));
  if (!values) redirect("/admin/settings?error=input");
  const { data: now, error: readErr } = await db.from("app_settings").select("key, value").in("key", [...SETTING_KEYS]);
  if (readErr) redirect("/admin/settings?error=failed");
  const old = new Map(now.map((r) => [r.key, r.value]));
  for (const key of SETTING_KEYS) {
    if ((old.get(key) ?? null) === values[key]) continue; // the log shows only what really changed
    const { error } = await db.rpc("admin_set_setting", { p_key: key, p_value: values[key] });
    if (error) redirect("/admin/settings?error=failed");
  }
  revalidatePath("/", "layout");
  redirect("/admin/settings?saved=1");
}

export async function verifySchool(formData: FormData) {
  const db = await adminDb();
  const id = uuid(formData.get("id"));
  if (!id) redirect("/admin/schools?error=input");
  const { error } = await db.rpc("admin_verify_school", { p_id: id });
  redirect(error ? "/admin/schools?error=failed" : "/admin/schools?saved=1");
}

export async function mergeSchools(formData: FormData) {
  const db = await adminDb();
  const from = uuid(formData.get("from"));
  const into = uuid(formData.get("into"));
  if (!from || !into || from === into) redirect("/admin/schools?error=input");
  const { error } = await db.rpc("admin_merge_schools", { p_from: from, p_into: into });
  redirect(error ? "/admin/schools?error=failed" : "/admin/schools?saved=1");
}

export async function savePlan(formData: FormData) {
  const db = await adminDb();
  const id = String(formData.get("id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const priceRaw = String(formData.get("price") ?? "").trim();
  const nums = ["edit_minutes", "posts", "sort"].map((k) => Number(String(formData.get(k) ?? "")));
  const price = priceRaw === "" ? null : Number(priceRaw);
  if (!/^[a-z][a-z0-9_]{1,19}$/.test(id) || !name || nums.some((n) => !Number.isInteger(n) || n < 0) || (price !== null && !Number.isFinite(price))) {
    redirect("/admin/plans?error=input");
  }
  const { error } = await db.rpc("admin_save_plan", { p_id: id, p_name: name, p_price: price, p_minutes: nums[0], p_posts: nums[1], p_sort: nums[2], p_active: formData.get("active") === "1" });
  redirect(error ? "/admin/plans?error=input" : "/admin/plans?saved=1");
}

export async function assignPlan(formData: FormData) {
  const db = await adminDb();
  const user = uuid(formData.get("user"));
  const plan = String(formData.get("plan") ?? "");
  if (!user || !/^[a-z][a-z0-9_]{1,19}$/.test(plan)) redirect("/admin/plans?error=input");
  const { error } = await db.rpc("admin_set_plan", { p_user: user, p_plan: plan });
  redirect(error ? "/admin/plans?error=input" : "/admin/plans?saved=1");
}

/** The admin says the failed support alerts were looked at. The database checks admin + two-factor and logs it. */
export async function ackFailedAlerts(formData: FormData) {
  const supabase = await createClient();
  // Only the alerts that were on the page: one that failed after it opened stays visible.
  const ids = formData.getAll("grant").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const { error } = await supabase.rpc("admin_ack_failed_support_notifications", { p_grants: ids });
  if (error) redirect("/admin?error=failed");
  revalidatePath("/admin");
  redirect("/admin?saved=1");
}
