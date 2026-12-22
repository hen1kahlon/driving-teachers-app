import "server-only";
import { createServiceClient, createClient } from "@/lib/supabase/server";
import { grantState, hashCode, safeAuditDetails, type Scope } from "./grant";

function codeKey(): string {
  const k = process.env.SUPPORT_CODE_KEY ?? process.env.ENCRYPTION_MASTER_KEY;
  if (!k) throw new Error("SUPPORT_CODE_KEY (or ENCRYPTION_MASTER_KEY) is not set");
  return k;
}
export const hashWithServerKey = (code: string) => hashCode(code, codeKey());

/** Appends to the audit log. Details are filtered to a short allowlist. */
export async function audit(action: string, teacherId: string | null, actorId: string, details: Record<string, unknown> = {}) {
  const svc = createServiceClient();
  const { error } = await svc
    .from("audit_log")
    .insert({ action, teacher_id: teacherId, actor_id: actorId, details: safeAuditDetails(details) });
  if (error) throw new Error("audit write failed");
}

/** True only for a signed-in admin with a two-factor session. Checked in the database. */
export async function currentAdmin(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return null;
  const { data: ok } = await supabase.rpc("is_admin");
  return ok ? id : null;
}

export type OpenGrant = { id: string; teacherId: string; scopes: Scope[]; accessExpiresAt: string };

/**
 * The one gate for every support view. The grant must belong to this admin,
 * be redeemed, not revoked, not expired, and include the scope. Checked on
 * every request, so a cancel by the teacher takes effect at once.
 */
export async function requireSupportAccess(grantId: string, scope?: Scope): Promise<OpenGrant | null> {
  const adminId = await currentAdmin();
  if (!adminId) return null;
  const svc = createServiceClient();
  const { data: g } = await svc
    .from("support_grants")
    .select("id, teacher_id, scopes, redeemed_by, code_expires_at, redeemed_at, access_expires_at, revoked_at")
    .eq("id", grantId)
    .maybeSingle();
  if (!g || g.redeemed_by !== adminId) return null;
  if (grantState(g) !== "active" || (scope && !g.scopes.includes(scope))) return null;
  return { id: g.id, teacherId: g.teacher_id, scopes: g.scopes as Scope[], accessExpiresAt: g.access_expires_at! };
}
