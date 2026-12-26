import { setAlphaVatIncluded } from "@/app/income/alpha-vat-action";
import { SubmitButton } from "./SubmitButton";

/** Asks, once, whether Alpha Drive amounts include VAT. Until then their VAT is unknown and we say so. */
export function AlphaVatQuestion({ children }: { children?: React.ReactNode }) {
  return (
    <div className="card">
      <h3>המע&quot;מ בדוחות של אלפא דרייב</h3>
      {children}
      <p>בדוח של אלפא דרייב יש סכום אחד לכל מסמך, בלי פירוט מע&quot;מ. האם הסכומים בו כוללים מע&quot;מ?</p>
      <p className="muted">אם כן, נחלץ את המע&quot;מ מכל סכום לפי השיעור שהיה בתוקף בתאריך המסמך. אם לא בטוחים, כדאי לשאול את רואה החשבון ולהשאיר ככה בינתיים.</p>
      <form action={setAlphaVatIncluded.bind(null, true)}>
        <SubmitButton pendingText="שומר...">כן, הסכומים כוללים מע&quot;מ</SubmitButton>
      </form>
    </div>
  );
}

export function AlphaVatConfirmed() {
  return (
    <form action={setAlphaVatIncluded.bind(null, false)}>
      <p className="muted">
        אישרת שהסכומים באלפא דרייב כוללים מע&quot;מ, והוא מחושב מהם.{" "}
        <button className="btn link small" type="submit" style={{ display: "inline" }}>ביטול האישור</button>
      </p>
    </form>
  );
}
