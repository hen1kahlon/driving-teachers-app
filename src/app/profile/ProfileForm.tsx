"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { PrivateField } from "@/lib/mask";
import { SOFTWARE_OPTIONS } from "@/lib/validation";
import { saveProfile, type ProfileFormState } from "./actions";
import { BusinessFields } from "./BusinessFields";
import { PrivateFields, PrivateInput } from "./PrivateFields";
import { SchoolPicker, type School } from "./SchoolPicker";

export type ProfileValues = {
  fullName: string;
  phone: string;
  businessType: string;
  ownerId: string;
  dealerNumber: string;
  companyNumber: string;
  businessName: string;
  street: string;
  city: string;
  zip: string;
  openedOn: string;
  taxFileNumber: string;
  vatPeriodMonths: string;
  vatDetailed: string;
  advanceMethod: string;
  advanceRate: string;
  advancePeriodMonths: string;
  booksBasis: string;
  teachingVehicles: string;
  teachingMotorcycles: string;
  hasEmployees: string;
  filingAccess: string;
  schoolId: string | null;
  software: string;
  softwareOther: string;
  accountantName: string;
  accountantEmail: string;
  reportPeriodMonths: number;
};

export function ProfileForm({ initial, masks = {}, schools, submitLabel }: { initial: ProfileValues; masks?: Partial<Record<PrivateField, string>>; schools: School[]; submitLabel: string }) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(saveProfile, {});
  const [software, setSoftware] = useState(initial.software);
  const err = state.errors ?? {};
  const form = useRef<HTMLFormElement>(null);

  // The form is long and its button is at the end: go to the first field that needs fixing.
  useEffect(() => {
    if (!state.errors) return;
    let el = form.current?.querySelector("p.error")?.previousElementSibling;
    while (el && !el.matches("input, select, label:has(input), .private")) el = el.previousElementSibling;
    if (el?.matches("label, .private")) el = el.querySelector("input:not([type=hidden])");
    if (!(el instanceof HTMLElement)) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center" });
  }, [state]);

  // Submit without React's automatic form reset, so a validation error never
  // wipes what the teacher already typed.
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  }

  return (
    <form ref={form} onSubmit={onSubmit} noValidate>
      <PrivateFields masks={masks}>
      <div className="card">
        <h2>פרטים אישיים</h2>
        <label htmlFor="fullName">שם פרטי ושם משפחה, כמו בתעודת הזהות</label>
        <input id="fullName" name="fullName" autoComplete="name" defaultValue={initial.fullName} />
        {err.fullName && <p className="error">{err.fullName}</p>}

        <label htmlFor="phone">טלפון</label>
        <PrivateInput name="phone" label="טלפון" type="tel" dir="ltr" inputMode="tel" autoComplete="tel" initial={initial.phone} />
        {err.phone && <p className="error">{err.phone}</p>}

        <label htmlFor="ownerId">תעודת זהות שלך</label>
        <PrivateInput name="ownerId" label="תעודת זהות" dir="ltr" inputMode="numeric" autoComplete="off" initial={initial.ownerId} />
        <p className="muted">נשמר מוצפן. רק את/ה רואה אותו.</p>
        {err.ownerId && <p className="error">{err.ownerId}</p>}
      </div>

      <BusinessFields initial={initial} err={err} />

      <div className="card">
        <h2>העבודה שלך</h2>
        <SchoolPicker schools={schools} initialId={initial.schoolId} error={err.schoolId} />

        <label htmlFor="software">באיזו תוכנה את/ה משתמש/ת לקבלות?</label>
        <select id="software" name="software" value={software} onChange={(e) => setSoftware(e.target.value)}>
          <option value="" disabled>
            בחירה
          </option>
          {SOFTWARE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {err.software && <p className="error">{err.software}</p>}
        {software === "other" && (
          <>
            <label htmlFor="softwareOther">איזו תוכנה?</label>
            <input id="softwareOther" name="softwareOther" defaultValue={initial.softwareOther} />
            {err.softwareOther && <p className="error">{err.softwareOther}</p>}
          </>
        )}
      </div>

      <div className="card">
        <h2>רואה החשבון</h2>
        <p className="muted">אפשר להשלים אחר כך. שום דבר לא נשלח אליו בלי האישור שלך.</p>
        <label htmlFor="accountantName">שם</label>
        <input id="accountantName" name="accountantName" defaultValue={initial.accountantName} />
        <label htmlFor="accountantEmail">מייל</label>
        <PrivateInput name="accountantEmail" label="מייל של רואה החשבון" type="email" dir="ltr" initial={initial.accountantEmail} />
        {err.accountantEmail && <p className="error">{err.accountantEmail}</p>}

        <label htmlFor="reportPeriodMonths">כל כמה חודשים לשלוח לו חבילה?</label>
        <select id="reportPeriodMonths" name="reportPeriodMonths" defaultValue={String(initial.reportPeriodMonths)}>
          <option value="1">כל חודש</option>
          <option value="2">כל חודשיים</option>
          <option value="3">כל שלושה חודשים</option>
          <option value="6">כל חצי שנה</option>
          <option value="12">פעם בשנה</option>
        </select>
        {err.reportPeriodMonths && <p className="error">{err.reportPeriodMonths}</p>}
      </div>

      <div className="card">
        <label htmlFor="detailsConfirmed">
          <input id="detailsConfirmed" name="detailsConfirmed" type="checkbox" style={{ width: "auto", marginInlineEnd: 8 }} />
          בדקתי, והפרטים נכונים ותואמים לרישום ברשות המסים
        </label>
        {err.detailsConfirmed && <p className="error">{err.detailsConfirmed}</p>}
      </div>

      {state.message && <p className="error" role="alert">{state.message}</p>}
      {Object.keys(err).length > 0 && <p className="error" role="alert">יש שדות שצריך לתקן.</p>}
      <button className="btn" type="submit" disabled={pending}>
        {pending ? "שומר..." : submitLabel}
      </button>
      </PrivateFields>
    </form>
  );
}
