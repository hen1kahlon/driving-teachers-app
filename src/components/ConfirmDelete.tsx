/**
 * Deleting takes two taps: the first opens the warning, the second deletes. Plain HTML, so it also works before
 * the page's scripts have loaded. `children` is the form that deletes.
 */
export function ConfirmDelete({ label, warning, children }: { label: string; warning: string; children: React.ReactNode }) {
  return (
    <details className="confirm">
      <summary className="btn secondary danger">{label}</summary>
      <div className="confirm-body" role="group" aria-label={label}>
        <p className="warn">{warning}</p>
        {children}
        <p className="muted">התחרטת? לחיצה נוספת על &quot;{label}&quot; סוגרת, ושום דבר לא משתנה.</p>
      </div>
    </details>
  );
}

/** For income reports and receipts. The law asks to keep them, so we say it before they are gone. */
export const KEEP_BY_LAW = "זה מסמך של העסק, והחוק מחייב לשמור אותו כמה שנים. לפני שמוחקים כדאי לוודא שיש לך עותק. אי אפשר לשחזר אחרי המחיקה.";
