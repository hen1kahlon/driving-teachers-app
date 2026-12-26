"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { signedInTeacher } from "@/lib/expenses/view";
import { formatCode, generateCode, grantState, parseDuration, parseScopes } from "@/lib/support/grant";
import { audit, hashWithServerKey } from "@/lib/support/service";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export type CreateState = { code?: string; error?: string };

/** Creates a one-time code. The code is shown once, here, and only its hash is stored. */
export async function createSupportGrant(_prev: CreateState, formData: FormData): Promise<CreateState> {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const scopes = parseScopes(formData.getAll("scope").map(String));
  if (!scopes.length) return { error: "צריך לבחור לפחות אזור אחד שהתמיכה תוכל לראות." };
  const minutes = parseDuration(formData.get("minutes") as string | null);

  const svc = createServiceClient();
  // One open grant at a time: close earlier ones that are still waiting or active.
  const { data: open, error: openErr } = await svc
    .from("support_grants")
    .select("id, code_expires_at, redeemed_at, access_expires_at, revoked_at")
    .eq("teacher_id", teacherId)
    .is("revoked_at", null);
  if (openErr) return { error: "לא הצלחנו ליצור קוד. אפשר לנסות שוב." };
  for (const g of open) {
    const state = grantState(g);
    if (state === "waiting" || state === "active") {
      const { error: closeErr } = await svc.from("support_grants").update({ revoked_at: new Date().toISOString() }).eq("id", g.id);
      if (closeErr) return { error: "לא הצלחנו לסגור את הגישה הקודמת, ולכן לא נוצר קוד חדש. אפשר לנסות שוב." };
      await audit("support.revoked", teacherId, teacherId, { grant_id: g.id, reason: "replaced" });
    }
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    const { data, error } = await svc
      .from("support_grants")
      .insert({ teacher_id: teacherId, code_hash: hashWithServerKey(code), scopes, duration_minutes: minutes })
      .select("id")
      .single();
    if (error) {
      if (error.code === "23505") continue; // hash collision, draw again
      return { error: "לא הצלחנו ליצור קוד. אפשר לנסות שוב." };
    }
    await audit("support.code.created", teacherId, teacherId, { grant_id: data.id, scopes, duration_minutes: minutes });
    return { code: formatCode(code) };
  }
  return { error: "לא הצלחנו ליצור קוד. אפשר לנסות שוב." };
}

/** The teacher cancels at any moment. Takes effect on the next request support makes. */
export async function revokeSupportGrant(formData: FormData) {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient(); // Row Level Security: only the teacher's own grant
  const { data, error } = await supabase
    .from("support_grants")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  // Saying "cancelled" while support still has access would be the worst mistake here.
  if (error) redirect("/support?e=revoke");
  if (data) await audit("support.revoked", teacherId, teacherId, { grant_id: id, reason: "teacher" });
  revalidatePath("/", "layout"); // the strip at the top of every page must stop saying "connected" at once
  redirect("/support?revoked=1");
}
