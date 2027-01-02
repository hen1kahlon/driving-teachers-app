"use server";

import { redirect } from "next/navigation";
import { logEvent } from "@/lib/log";
import { isPrivateField, withKept, type PrivateField } from "@/lib/mask";
import { privateDetails } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { encryptFields } from "@/lib/teacher-secrets";
import { businessFacts, profileSchema } from "@/lib/validation";

export type ProfileFormState = {
  errors?: Record<string, string>;
  message?: string;
};

/** The details the teacher asked to see, of the signed-in teacher only. Null when they could not be read. */
export async function revealDetails(names: PrivateField[]): Promise<Partial<Record<PrivateField, string>> | null> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const teacherId = claims?.claims?.sub;
  if (!teacherId || !Array.isArray(names)) return null;
  try {
    const all = await privateDetails(teacherId);
    return Object.fromEntries(names.filter(isPrivateField).map((n) => [n, all[n]]));
  } catch {
    logEvent({ event: "profile.reveal", status: "failed" });
    return null;
  }
}

export async function saveProfile(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const teacherId = claims?.claims?.sub;
  if (!teacherId) redirect("/login");

  let fields: Record<string, FormDataEntryValue> = Object.fromEntries(formData);
  if (formData.has("kept")) {
    try {
      fields = withKept(formData, await privateDetails(teacherId));
    } catch {
      logEvent({ event: "profile.save", status: "read_failed" });
      return { message: "השמירה לא הצליחה. נסה/י שוב בעוד רגע." };
    }
  }
  const parsed = profileSchema.safeParse(fields);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      errors[key] ??= issue.message;
    }
    return { errors };
  }
  const p = parsed.data;
  const b = businessFacts(p);

  let enc;
  try {
    enc = await encryptFields(teacherId, {
      national_id: b.businessNumber,
      owner_id: p.ownerId,
      business_name: b.businessName,
      business_street: p.street,
      business_city: p.city,
      business_zip: p.zip,
      tax_file: p.taxFileNumber,
      accountant_name: p.accountantName,
      accountant_email: p.accountantEmail?.toLowerCase(),
    });
  } catch {
    logEvent({ event: "profile.save", status: "encrypt_failed" });
    return { message: "השמירה לא הצליחה. נסה/י שוב בעוד רגע." };
  }

  const { error } = await supabase.from("teacher_profiles").upsert({
    user_id: teacherId,
    full_name: p.fullName,
    phone: p.phone,
    school_id: p.schoolId,
    software: p.software,
    software_other: p.software === "other" ? p.softwareOther : null,
    national_id_enc: enc.national_id,
    accountant_name_enc: enc.accountant_name ?? null,
    accountant_email_enc: enc.accountant_email ?? null,
    report_period_months: p.reportPeriodMonths,
    business_type: p.businessType,
    owner_id_enc: enc.owner_id,
    business_name_enc: enc.business_name,
    business_street_enc: enc.business_street,
    business_city_enc: enc.business_city,
    business_zip_enc: enc.business_zip ?? null,
    tax_file_enc: enc.tax_file ?? null,
    business_opened_on: p.openedOn,
    vat_period_months: p.vatPeriodMonths,
    vat_detailed: p.vatDetailed,
    advance_method: p.advanceMethod,
    advance_rate: b.advanceRate,
    advance_period_months: b.advancePeriodMonths,
    books_basis: p.booksBasis,
    teaching_vehicles: p.teachingVehicles,
    teaching_motorcycles: p.teachingMotorcycles,
    has_employees: p.hasEmployees,
    filing_access: p.filingAccess,
    business_confirmed_at: new Date().toISOString(),
  });
  if (error) {
    logEvent({ event: "profile.save", status: "db_failed", code: error.code });
    return { message: "השמירה לא הצליחה. נסה/י שוב בעוד רגע." };
  }

  logEvent({ event: "profile.save", status: "ok" });
  redirect("/home?saved=1");
}

export type AddSchoolResult = {
  id?: string;
  name?: string;
  city?: string | null;
  /** true when a school with a similar name already existed and was reused */
  existed?: boolean;
  error?: string;
};

export async function addSchool(name: string, city: string): Promise<AddSchoolResult> {
  const supabase = await createClient();
  const trimmed = name.trim();
  if (trimmed.length < 2) return { error: "צריך שם של בית ספר" };
  const { data, error } = await supabase
    .rpc("add_school", { p_name: trimmed, p_city: city.trim() || null })
    .single<{ id: string; name: string; city: string | null; existed: boolean }>();
  if (error || !data) {
    logEvent({ event: "school.add", status: "failed", code: error?.code });
    return { error: "לא הצלחנו להוסיף. נסה/י שוב." };
  }
  return { id: data.id, name: data.name, city: data.city, existed: data.existed };
}
