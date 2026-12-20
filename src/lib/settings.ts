import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function getAppName(): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("value").eq("key", "app_name").maybeSingle();
  return typeof data?.value === "string" ? data.value : "שם זמני";
}

export async function getRealTeachersOpen(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("real_teachers_open");
  return Boolean(data);
}
