import { savePageVat } from "@/app/vat/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { DOC_TYPE_HE } from "@/lib/expenses/messages";
import type { PageView } from "@/lib/expenses/view";
import { SHARE_HE, VAT_SHARES } from "@/lib/tax/vat-report";

/** The answers the VAT report needs about one document. Empty means "as I answered for this kind of expense". */
export function VatForm({ p }: { p: PageView }) {
  return (
    <details className="card" id="vat">
      <summary>המע&quot;מ של ההוצאה הזו</summary>
      <form action={savePageVat.bind(null, p.id)}>
        <label htmlFor="documentType">סוג המסמך</label>
        <select id="documentType" name="documentType" defaultValue={p.document_type ?? ""} required>
          <option value="" disabled>צריך לבחור</option>
          {Object.entries(DOC_TYPE_HE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <p className="muted">מע&quot;מ מנכים רק לפי חשבונית מס. קבלה רגילה לא מספיקה.</p>
        <label htmlFor="share">כמה מע&quot;מ לנכות</label>
        <select id="share" name="share" defaultValue={p.vat_share ?? ""}>
          <option value="">כמו שעניתי לסוג ההוצאה הזה</option>
          {VAT_SHARES.map((s) => <option key={s} value={s}>{SHARE_HE[s]}</option>)}
        </select>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" name="equipment" defaultChecked={p.is_equipment} style={{ width: "auto" }} />
          זה ציוד לשנים, כמו מחשב או ריהוט
        </label>
        <label htmlFor="supplierId">מספר העוסק של הספק (9 ספרות)</label>
        <input id="supplierId" name="supplierId" inputMode="numeric" dir="ltr" pattern="[0-9]{9}" maxLength={9} defaultValue={p.vendorBusinessId ?? ""} />
        <label htmlFor="invoiceNumber">מספר החשבונית</label>
        <input id="invoiceNumber" name="invoiceNumber" dir="ltr" maxLength={40} defaultValue={p.invoiceNumber ?? ""} />
        <p className="muted">בלי שני המספרים האלה אי אפשר לנכות מע&quot;מ.</p>
        <label htmlFor="allocation">מספר הקצאה (9 ספרות, אם מופיע)</label>
        <input id="allocation" name="allocation" inputMode="numeric" dir="ltr" pattern="[0-9]{9}" maxLength={9} defaultValue={p.allocationNumber ?? ""} />
        <SubmitButton pendingText="שומר...">שמירה</SubmitButton>
      </form>
    </details>
  );
}
