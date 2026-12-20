import "server-only";
import type { ProfileValues } from "@/app/profile/ProfileForm";
import type { School } from "@/app/profile/SchoolPicker";
import { createClient } from "@/lib/supabase/server";
import { decryptFields } from "@/lib/teacher-secrets";

export async function loadProfilePage(teacherId: string): Promise<{ values: ProfileValues; schools: School[]; exists: boolean }> {
  const supabase = await createClient();
  const [{ data: profile }, { data: schools }, { data: settings }] = await Promise.all([
    supabase.from("teacher_profiles").select("*").eq("user_id", teacherId).maybeSingle(),
    supabase.from("schools").select("id, name, city").order("name"),
    supabase.from("app_settings").select("value").eq("key", "default_report_period_months").maybeSingle(),
  ]);

  const defaultPeriod = typeof settings?.value === "number" ? settings.value : 2;
  if (!profile) {
    return {
      exists: false,
      schools: schools ?? [],
      values: {
        fullName: "",
        phone: "",
        nationalId: "",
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
    accountant_name: profile.accountant_name_enc,
    accountant_email: profile.accountant_email_enc,
  });
  return {
    exists: true,
    schools: schools ?? [],
    values: {
      fullName: profile.full_name,
      phone: profile.phone,
      nationalId: plain.national_id ?? "",
      schoolId: profile.school_id,
      software: profile.software,
      softwareOther: profile.software_other ?? "",
      accountantName: plain.accountant_name ?? "",
      accountantEmail: plain.accountant_email ?? "",
      reportPeriodMonths: profile.report_period_months,
    },
  };
}
