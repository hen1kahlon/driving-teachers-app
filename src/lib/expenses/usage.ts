import "server-only";
import { createClient } from "@/lib/supabase/server";
import { israelDate } from "./checks";

export type OcrUsageInfo = { used: number; cap: number; alertAt: number; month: string };

export async function getOcrUsage(teacherId: string): Promise<OcrUsageInfo> {
  const supabase = await createClient();
  const month = `${israelDate(new Date()).slice(0, 7)}-01`;
  const [{ data: usage }, { data: settings }] = await Promise.all([
    supabase.from("ocr_usage").select("pages").eq("teacher_id", teacherId).eq("month", month).maybeSingle(),
    supabase.from("app_settings").select("key, value").in("key", ["ocr_monthly_cap", "ocr_alert_at"]),
  ]);
  const num = (k: string, d: number) => {
    const v = settings?.find((s) => s.key === k)?.value;
    return typeof v === "number" ? v : d;
  };
  return { used: usage?.pages ?? 0, cap: num("ocr_monthly_cap", 150), alertAt: num("ocr_alert_at", 100), month };
}
