"use client";

import { useState } from "react";
import { BUSINESS_TYPES, countedTeachingVehicles } from "@/lib/validation";
import { isPrivateField } from "@/lib/mask";
import { PrivateInput } from "./PrivateFields";
import type { ProfileValues } from "./ProfileForm";

type Option = { value: string; label: string };
type Errors = Record<string, string>;

const VAT_PERIOD: Option[] = [
  { value: "2", label: "כל חודשיים" },
  { value: "1", label: "כל חודש" },
];
const VAT_DETAILED: Option[] = [
  { value: "no", label: "לא" },
  { value: "yes", label: "כן" },
  { value: "unknown", label: "לא בטוח/ה" },
];
const ADVANCE_METHOD: Option[] = [
  { value: "rate", label: "לפי אחוז מההכנסות" },
  { value: "amount", label: "סכום קבוע" },
  { value: "none", label: "אני לא משלם/ת מקדמות" },
  { value: "unknown", label: "לא בטוח/ה" },
];
const ADVANCE_PERIOD: Option[] = [
  { value: "2", label: "כל חודשיים" },
  { value: "1", label: "כל חודש" },
];
const BOOKS_BASIS: Option[] = [
  { value: "cash", label: "כשהכסף מתקבל (מזומן)" },
  { value: "accrual", label: "כשהשיעור ניתן (מצטבר)" },
  { value: "unknown", label: "לא בטוח/ה" },
];
const YES_NO: Option[] = [
  { value: "no", label: "לא" },
  { value: "yes", label: "כן" },
];
const FILING_ACCESS: Option[] = [
  { value: "personal_area", label: "אני נכנס/ת לאזור האישי בעצמי" },
  { value: "smart_card", label: "יש לי כרטיס חכם" },
  { value: "representative", label: "רק רואה חשבון או יועץ מס נכנס" },
  { value: "none", label: "עוד אין לי כניסה" },
];

function Select(props: {
  name: string;
  label: string;
  options: Option[];
  initial: string;
  error?: string;
  hint?: string;
  onChange?: (v: string) => void;
}) {
  return (
    <>
      <label htmlFor={props.name}>{props.label}</label>
      <select id={props.name} name={props.name} defaultValue={props.initial} onChange={(e) => props.onChange?.(e.target.value)}>
        <option value="" disabled>
          בחירה
        </option>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {props.hint && <p className="muted">{props.hint}</p>}
      {props.error && <p className="error">{props.error}</p>}
    </>
  );
}

function Text(props: {
  name: string;
  label: string;
  initial: string;
  error?: string;
  hint?: string;
  numeric?: boolean;
  type?: string;
  autoComplete?: string;
  onChange?: (v: string) => void;
}) {
  const how = {
    type: props.type ?? "text",
    dir: props.numeric ? "ltr" : undefined,
    inputMode: props.numeric ? "numeric" : undefined,
    autoComplete: props.autoComplete ?? "off",
  } as const;
  return (
    <>
      <label htmlFor={props.name}>{props.label}</label>
      {isPrivateField(props.name) ? (
        <PrivateInput name={props.name} label={props.label} initial={props.initial} {...how} />
      ) : (
        <input id={props.name} name={props.name} defaultValue={props.initial} onChange={(e) => props.onChange?.(e.target.value)} {...how} />
      )}
      {props.hint && <p className="muted">{props.hint}</p>}
      {props.error && <p className="error">{props.error}</p>}
    </>
  );
}

/** Everything the official forms ask for. The list and the reasons: docs/tax-spec.md, section 2. */
export function BusinessFields({ initial, err }: { initial: ProfileValues; err: Errors }) {
  const [type, setType] = useState(initial.businessType);
  const [method, setMethod] = useState(initial.advanceMethod);
  const [vehicles, setVehicles] = useState(initial.teachingVehicles);
  const [motorcycles, setMotorcycles] = useState(initial.teachingMotorcycles);
  const company = type === "company";
  const doubleEntry = countedTeachingVehicles(Number(vehicles) || 0, Number(motorcycles) || 0) >= 5;

  return (
    <>
      <div className="card">
        <h2>העסק שלך</h2>
        <p className="muted">הפרטים האלה מופיעים בדוחות לרשות המסים. כדאי להעתיק אותם מתעודת העוסק או מהאזור האישי.</p>
        <Select
          name="businessType"
          label="סוג העסק"
          options={[...BUSINESS_TYPES]}
          initial={initial.businessType}
          onChange={setType}
          error={err.businessType}
          hint="האפליקציה מתאימה רק לעוסק מורשה ולחברה."
        />
        {company && <Text name="companyNumber" label="מספר החברה (ח.פ)" numeric initial={initial.companyNumber} error={err.companyNumber} />}
        {type === "licensed_dealer" && (
          <Text
            name="dealerNumber"
            label="מספר עוסק מורשה, רק אם הוא שונה מהת.ז"
            numeric
            initial={initial.dealerNumber}
            error={err.dealerNumber}
          />
        )}
        <Text
          name="businessName"
          label={company ? "שם החברה, כמו ברשם החברות" : "שם העסק"}
          autoComplete="organization"
          initial={initial.businessName}
          error={err.businessName}
          hint={company ? undefined : "אם אין שם נפרד, אפשר להשאיר ריק ונשתמש בשם שלך."}
        />
        <Text name="street" label="כתובת העסק: רחוב ומספר" autoComplete="street-address" initial={initial.street} error={err.street} />
        <Text name="city" label="יישוב" autoComplete="address-level2" initial={initial.city} error={err.city} />
        <Text name="zip" label="מיקוד (לא חובה)" numeric autoComplete="postal-code" initial={initial.zip} error={err.zip} />
        <Text name="openedOn" label="מתי נפתח העסק?" type="date" initial={initial.openedOn} error={err.openedOn} />
        <p className="muted">מספרי הזיהוי, שם העסק והכתובת נשמרים מוצפנים.</p>
      </div>

      <div className="card">
        <h2>רכבי הלימוד</h2>
        <Text
          name="teachingVehicles"
          label="כמה רכבים ומשאיות ללימוד?"
          numeric
          initial={initial.teachingVehicles}
          onChange={setVehicles}
          error={err.teachingVehicles}
        />
        <Text
          name="teachingMotorcycles"
          label="כמה אופנועים וקטנועים ללימוד?"
          numeric
          initial={initial.teachingMotorcycles}
          onChange={setMotorcycles}
          error={err.teachingMotorcycles}
        />
        {doubleEntry && (
          <p className="warn">עם מספר כזה של רכבים החוק דורש הנהלת חשבונות כפולה. האפליקציה לא מחליפה אותה, וצריך לעבוד עם מנהל חשבונות.</p>
        )}
      </div>

      <div className="card">
        <h2>הדיווח שלך</h2>
        <Select
          name="vatPeriodMonths"
          label={'כל כמה זמן את/ה מדווח/ת למע"מ?'}
          options={VAT_PERIOD}
          initial={initial.vatPeriodMonths}
          error={err.vatPeriodMonths}
        />
        <Select
          name="vatDetailed"
          label={'האם את/ה מגיש/ה דוח מע"מ מפורט (רשימת חשבוניות)?'}
          options={VAT_DETAILED}
          initial={initial.vatDetailed}
          error={err.vatDetailed}
        />
        <Select
          name="advanceMethod"
          label="איך נקבעות המקדמות שלך למס הכנסה?"
          options={ADVANCE_METHOD}
          initial={initial.advanceMethod}
          onChange={setMethod}
          error={err.advanceMethod}
          hint="זה כתוב בהודעה או בפנקס המקדמות שקיבלת ממס הכנסה."
        />
        {method === "rate" && (
          <>
            <label htmlFor="advanceRate">מה האחוז?</label>
            <input id="advanceRate" name="advanceRate" dir="ltr" inputMode="decimal" autoComplete="off" defaultValue={initial.advanceRate} />
            {err.advanceRate && <p className="error">{err.advanceRate}</p>}
            <Select
              name="advancePeriodMonths"
              label="כל כמה זמן משלמים מקדמה?"
              options={ADVANCE_PERIOD}
              initial={initial.advancePeriodMonths}
              error={err.advancePeriodMonths}
            />
          </>
        )}
        <Select
          name="booksBasis"
          label="מתי נרשמת הכנסה בספרים?"
          options={BOOKS_BASIS}
          initial={initial.booksBasis}
          error={err.booksBasis}
        />
        <Select
          name="hasEmployees"
          label={company ? "האם החברה משלמת משכורות, כולל לך?" : "האם יש לך עובדים?"}
          options={YES_NO}
          initial={initial.hasEmployees}
          error={err.hasEmployees}
        />
        <Text
          name="taxFileNumber"
          label={company ? "מספר תיק במס הכנסה, רק אם הוא שונה מהח.פ" : "מספר תיק במס הכנסה, רק אם הוא שונה מהת.ז"}
          numeric
          initial={initial.taxFileNumber}
          error={err.taxFileNumber}
        />
        <Select
          name="filingAccess"
          label="איך נכנסים לחשבון שלך באתר רשות המסים?"
          options={FILING_ACCESS}
          initial={initial.filingAccess}
          error={err.filingAccess}
          hint="לא נבקש ממך סיסמה לאתר רשות המסים, ואין לשמור אותה כאן."
        />
        {company && <p className="muted">את הדוח השנתי של חברה חייב לאשר רואה חשבון.</p>}
      </div>
    </>
  );
}
