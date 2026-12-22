"use server";

import { redirect } from "next/navigation";
import { normalizeCode } from "@/lib/support/grant";
import { audit, currentAdmin, hashWithServerKey } from "@/lib/support/service";
import { createServiceClient } from "@/lib/supabase/server";

const MAX_FAILED = 5; // wrong codes per admin per 10 minutes

export async function redeemSupportCode(formData: FormData) {
  const adminId = await currentAdmin();
  if (!adminId) redirect("/admin");
  const svc = createServiceClient();

  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count } = await svc
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("actor_id", adminId)
    .eq("action", "support.redeem.failed")
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_FAILED) redirect("/admin?error=locked");

  const code = normalizeCode(String(formData.get("code") ?? ""));
  const { data } = code ? await svc.rpc("redeem_support_grant", { p_hash: hashWithServerKey(code), p_admin: adminId }) : { data: null };
  const grant = Array.isArray(data) ? data[0] : null;
  if (!grant) {
    await audit("support.redeem.failed", null, adminId, {});
    redirect("/admin?error=code");
  }
  await audit("support.redeemed", grant.teacher_id, adminId, { grant_id: grant.grant_id, scopes: grant.scopes });
  redirect(`/admin/support/${grant.grant_id}`);
}

/** The admin ends a session early. */
export async function endSupportSession(formData: FormData) {
  const adminId = await currentAdmin();
  if (!adminId) redirect("/admin");
  const id = String(formData.get("id") ?? "");
  const svc = createServiceClient();
  const { data } = await svc
    .from("support_grants")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("redeemed_by", adminId)
    .is("revoked_at", null)
    .select("teacher_id")
    .maybeSingle();
  if (data) await audit("support.revoked", data.teacher_id, adminId, { grant_id: id, reason: "admin" });
  redirect("/admin?ended=1");
}
