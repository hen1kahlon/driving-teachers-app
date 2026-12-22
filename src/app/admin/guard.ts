import "server-only";
import { notFound, redirect } from "next/navigation";
import { currentAdmin } from "@/lib/support/service";
import { createClient } from "@/lib/supabase/server";

/**
 * Every admin page starts here. A non-admin gets "not found", so the area does
 * not even reveal itself. An admin without a two-factor session is sent to the
 * verification page.
 */
export async function requireAdmin(): Promise<string> {
  const id = await currentAdmin();
  if (id) return id;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  const { data: role } = await supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle();
  if (role?.role === "admin") redirect("/admin/mfa");
  notFound();
}
