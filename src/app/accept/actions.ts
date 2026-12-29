"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { logEvent } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { signedName, TERMS, TERMS_VERSION } from "@/lib/terms";

export type AcceptState = { error?: string; name?: string; agreed?: boolean };

/** The teacher signs the terms. The database sets the time, and a signature can never be changed. */
export async function acceptTerms(_prev: AcceptState, form: FormData): Promise<AcceptState> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) redirect("/login");

  const typed = String(form.get("signedName") ?? "").slice(0, 80), agreed = form.get("agree") === "on", name = signedName(typed);
  const back = (error: string): AcceptState => ({ error, name: typed, agreed });
  // Whoever opened the page before the text changed has not read what would be saved.
  if (form.get("version") !== TERMS_VERSION) return back("התקנון התעדכן בינתיים. צריך לרענן את העמוד ולקרוא שוב.");
  if (!name) return back("צריך לכתוב שם פרטי ושם משפחה.");
  if (!agreed) return back("צריך לסמן שקראת את התקנון ושמוסכם עליך.");

  const text_hash = createHash("sha256").update(JSON.stringify(TERMS)).digest("hex");
  const { error } = await supabase.from("terms_acceptances").insert({ teacher_id: teacherId, version: TERMS_VERSION, text_hash, signed_name: name });
  if (error && error.code !== "23505") { // signed already, in another tab
    logEvent({ event: "terms_accept_failed", code: error.code });
    return back("האישור לא נשמר. אפשר לנסות שוב.");
  }
  redirect("/home");
}
