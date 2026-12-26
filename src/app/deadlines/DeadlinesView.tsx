import Link from "next/link";
import { calendarCovers, daysUntil, deadlineTitle, dueText, isOpen, shortDate, URGENT_DAYS, type Deadline } from "@/lib/tax/deadlines";
import type { LoadedDeadlines } from "@/lib/tax/load";
import { findRule, type TaxRuleKey } from "@/lib/tax/rules";

type FormAction = (data: FormData) => void | Promise<void>;

const FILE_AT: Record<Deadline["variant"], string> = {
  periodic: "https://www.gov.il/he/service/reporting-or-payment-of-vat-reports",
  detailed: "https://www.gov.il/he/service/detailed-vat-reporting",
  rate: "https://www.gov.il/he/service/itc-payment-online-incometax",
  fixed: "https://www.gov.il/he/service/itc-payment-online-incometax",
};

const AMOUNTS: { key: TaxRuleKey; label: string }[] = [
  { key: "vat_rate", label: 'שיעור המע"מ' },
  { key: "allocation_number_above", label: 'מספר הקצאה נדרש בחשבונית מעל (לפני מע"מ)' },
  { key: "invoice_required_above", label: "חובה לבקש חשבונית מס בקנייה מעל" },
  { key: "vat_bimonthly_ceiling", label: 'דיווח מע"מ כל חודשיים, במחזור שנתי עד' },
  { key: "vat_late_fine", label: 'קנס על איחור בדוח מע"מ, לכל שבועיים' },
];

function amountText(key: TaxRuleKey, today: string): string | null {
  const r = findRule(key, today);
  if (!r) return null;
  return r.unit === "bp" ? `${r.value / 100}%` : `${(r.value / 100).toLocaleString("en-US")} ₪`;
}

function MarkButton({ d, action, label, className }: { d: Deadline; action: FormAction; label: string; className: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="kind" value={d.kind} />
      <input type="hidden" name="periodEnd" value={d.periodEnd} />
      <button className={className} type="submit">{label}</button>
    </form>
  );
}

export function DeadlinesView({ data, today, onFiled, onUndo }: { data: LoadedDeadlines; today: string; onFiled: FormAction; onUndo: FormAction }) {
  const { deadlines, profile, hasEmployees } = data;
  const open = deadlines.filter((d) => isOpen(d, today));
  const next = deadlines.filter((d) => !d.filed && !isOpen(d, today)).slice(0, 4);
  const done = deadlines.filter((d) => d.filed).slice(-4).reverse();

  return (
    <>
      <div className="card">
        <h2>להגשה עכשיו</h2>
        {open.length === 0 && <p className="ok">אין כרגע דוח שמחכה להגשה.</p>}
        {open.map((d) => (
          <div className="line" key={`${d.kind}${d.periodEnd}`}>
            <strong>{deadlineTitle(d)}</strong>
            <p className={daysUntil(today, d.due) <= URGENT_DAYS ? "warn" : "muted"}>{dueText(d.due, today)}</p>
            {d.dueIfDetailed && d.dueIfDetailed !== d.due && (
              <p className="muted">
                אם את/ה מגיש/ה דוח מפורט, המועד הוא {shortDate(d.dueIfDetailed)}. <Link href="/profile">עדכון בפרופיל</Link>
              </p>
            )}
            {d.variant !== "fixed" && <p><Link href={`/vat?month=${d.periodEnd.slice(0, 7)}`}>{d.kind === "vat" ? "המספרים לדוח" : "חישוב המקדמה"}</Link></p>}
            <a href={FILE_AT[d.variant]} target="_blank" rel="noreferrer">לאתר רשות המסים</a>
            <MarkButton d={d} action={onFiled} label={d.variant === "fixed" ? "שילמתי" : "הגשתי"} className="btn secondary" />
          </div>
        ))}
        <p className="muted">האפליקציה לא מגישה במקומך. הסימון רק מפסיק את התזכורת.</p>
      </div>

      {!calendarCovers(today) && (
        <p className="banner" role="status">מועדי הדיווח החדשים עוד לא עודכנו באפליקציה. כדאי לבדוק אותם באתר רשות המסים.</p>
      )}

      {next.length > 0 && (
        <div className="card">
          <h2>בהמשך</h2>
          {next.map((d) => (
            <div className="row" key={`${d.kind}${d.periodEnd}`}>
              <span>{deadlineTitle(d)}</span>
              <strong>{shortDate(d.due)}</strong>
            </div>
          ))}
        </div>
      )}

      {done.length > 0 && (
        <div className="card">
          <h2>סומנו כהוגשו</h2>
          {done.map((d) => (
            <div className="row" key={`${d.kind}${d.periodEnd}`}>
              <span>{deadlineTitle(d)}</span>
              <MarkButton d={d} action={onUndo} label="ביטול" className="btn link small" />
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2>מה לא כלול כאן</h2>
        {profile.advanceMethod === "unknown" && (
          <p className="warn">
            עוד לא סימנת איך נקבעות המקדמות שלך, ולכן אין עליהן תזכורת. <Link href="/profile">עדכון בפרופיל</Link>
          </p>
        )}
        {hasEmployees && <p className="warn">דיווח על שכר וניכויים של עובדים. אין עליו תזכורת באפליקציה.</p>}
        <p className="muted">ביטוח לאומי: המועד תלוי בדרך התשלום שלך, ומופיע בדף התשלומים שקיבלת.</p>
        <p className="muted">הדוח השנתי: המועד עוד לא נבדק.</p>
      </div>

      <div className="card">
        <h2>סכומים שכדאי להכיר</h2>
        {AMOUNTS.map(({ key, label }) => {
          const text = amountText(key, today);
          return (
            <div className="row" key={key}>
              <span>{label}</span>
              {text ? <strong className="amount">{text}</strong> : <span className="muted">עוד לא עודכן לשנה הזו</span>}
            </div>
          );
        })}
        <p className="muted">
          המועדים והסכומים לקוחים מהפרסומים של רשות המסים. היא מאפשרת בדרך כלל להגיש באינטרנט עד ה-19 בחודש, ואנחנו מציגים את המועד המוקדם. אם יש הבדל, האתר הרשמי קובע.
        </p>
      </div>
    </>
  );
}
