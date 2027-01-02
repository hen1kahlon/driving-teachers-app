import "server-only";
import type { ProfileValues } from "@/app/profile/ProfileForm";
import type { School } from "@/app/profile/SchoolPicker";
import { maskOf, PRIVATE_FIELDS, type PrivateField } from "@/lib/mask";
import { createClient } from "@/lib/supabase/server";
import { decryptFields } from "@/lib/teacher-secrets";

const text = (v: number | string | null | undefined) => (v == null ? "" : String(v));

type Profile = { values: ProfileValues; schools: School[]; exists: boolean; complete: boolean };

/** For the screen: a private detail that exists is not in `values`, only its mask is sent. */
export async function loadProfilePage(teacherId: string): Promise<Profile & { masks: Partial<Record<PrivateField, string>> }> {
  const p = await readProfile(teacherId);
  const masks: Partial<Record<PrivateField, string>> = {};
  for (const f of PRIVATE_FIELDS) {
    if (!p.values[f]) continue;
    masks[f] = maskOf(f, p.values[f]);
    p.values[f] = "";
  }
  return { ...p, masks };
}

/** The full private details of the signed-in teacher. `teacherId` must come from the verified session. */
export async function privateDetails(teacherId: string): Promise<Record<PrivateField, string>> {
  const { values } = await readProfile(teacherId);
  return Object.fromEntries(PRIVATE_FIELDS.map((f) => [f, values[f]])) as Record<PrivateField, string>;
}

/** `complete` is false for a profile from before the business questions were added. */
async function readProfile(teacherId: string): Promise<Profile> {
  const supabase = await createClient();
  const [{ data: profile, error: e1 }, { data: schools, error: e2 }, { data: settings }] = await Promise.all([
    supabase.from("teacher_profiles").select("*").eq("user_id", teacherId).maybeSingle(),
    supabase.from("schools").select("id, name, city").order("name"),
    supabase.from("app_settings").select("value").eq("key", "default_report_period_months").maybeSingle(),
  ]);

  // An empty form here would invite the teacher to type over details that exist.
  if (e1 || e2) throw new Error("profile_read_failed");
  const defaultPeriod = typeof settings?.value === "number" ? settings.value : 2;
  if (!profile) {
    return {
      exists: false,
      complete: false,
      schools: schools ?? [],
      values: {
        fullName: "",
        phone: "",
        businessType: "",
        ownerId: "",
        dealerNumber: "",
        companyNumber: "",
        businessName: "",
        street: "",
        city: "",
        zip: "",
        openedOn: "",
        taxFileNumber: "",
        vatPeriodMonths: "",
        vatDetailed: "",
        advanceMethod: "",
        advanceRate: "",
        advancePeriodMonths: "",
        booksBasis: "",
        teachingVehicles: "",
        teachingMotorcycles: "",
        hasEmployees: "",
        filingAccess: "",
        schoolId: null,
        software: "",
        softwareOther: "",
        accountantName: "",
        accountantEmail: "",
        reportPeriodMonths: defaultPeriod,
      },
    };
  }

  const plain = await decryptFields(teacherId, {
    national_id: profile.national_id_enc,
    owner_id: profile.owner_id_enc,
    business_name: profile.business_name_enc,
    business_street: profile.business_street_enc,
    business_city: profile.business_city_enc,
    business_zip: profile.business_zip_enc,
    tax_file: profile.tax_file_enc,
    accountant_name: profile.accountant_name_enc,
    accountant_email: profile.accountant_email_enc,
  });
  return {
    exists: true,
    complete: profile.business_type != null,
    schools: schools ?? [],
    values: {
      fullName: profile.full_name,
      phone: profile.phone,
      businessType: profile.business_type ?? "",
      ownerId: plain.owner_id ?? "",
      // Shown only when it differs from the teacher's own number. A profile from before the
      // business questions has one number of an unknown kind, so nothing is filled in for it.
      dealerNumber: profile.business_type === "licensed_dealer" && plain.national_id !== plain.owner_id ? (plain.national_id ?? "") : "",
      companyNumber: profile.business_type === "company" ? (plain.national_id ?? "") : "",
      businessName: plain.business_name ?? "",
      street: plain.business_street ?? "",
      city: plain.business_city ?? "",
      zip: plain.business_zip ?? "",
      openedOn: profile.business_opened_on ?? "",
      taxFileNumber: plain.tax_file ?? "",
      vatPeriodMonths: text(profile.vat_period_months),
      vatDetailed: profile.vat_detailed ?? "",
      advanceMethod: profile.advance_method ?? "",
      advanceRate: text(profile.advance_rate),
      advancePeriodMonths: text(profile.advance_period_months),
      booksBasis: profile.books_basis ?? "",
      teachingVehicles: text(profile.teaching_vehicles),
      teachingMotorcycles: text(profile.teaching_motorcycles),
      hasEmployees: profile.has_employees == null ? "" : profile.has_employees ? "yes" : "no",
      filingAccess: profile.filing_access ?? "",
      schoolId: profile.school_id,
      software: profile.software,
      softwareOther: profile.software_other ?? "",
      accountantName: plain.accountant_name ?? "",
      accountantEmail: plain.accountant_email ?? "",
      reportPeriodMonths: profile.report_period_months,
    },
  };
}
