"use client";

import { useActionState, startTransition } from "react";
import { CATEGORY_HE } from "@/lib/expenses/messages";
import { saveManual, type ManualState } from "./actions";

type Initial = { vendor: string; date: string; total: string; vat: string; category: string; vehicle: string };

export function ManualForm({ pageId, initial, submitLabel }: { pageId: string; initial: Initial; submitLabel: string }) {
  const [state, action, pending] = useActionState<ManualState, FormData>(saveManual.bind(null, pageId), undefined);
  return (
    <form
      onSubmit={(e) => {
        // Keep what the teacher typed if the server says something is missing.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <label htmlFor="vendor">ספק</label>
      <input id="vendor" name="vendor" defaultValue={initial.vendor} maxLength={120} />
      <label htmlFor="date">תאריך המסמך</label>
      <input id="date" name="date" type="date" defaultValue={initial.date} required />
      <label htmlFor="total">סכום כולל מע"מ (₪)</label>
      <input id="total" name="total" inputMode="decimal" dir="ltr" defaultValue={initial.total} required />
      <label htmlFor="vat">מע"מ (₪, אם מופיע)</label>
      <input id="vat" name="vat" inputMode="decimal" dir="ltr" defaultValue={initial.vat} />
      <label htmlFor="category">סוג</label>
      <select id="category" name="category" defaultValue={initial.category || "other"}>
        {Object.entries(CATEGORY_HE).map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
      <label htmlFor="vehicle">מספר רכב (בקבלת דלק)</label>
      <input id="vehicle" name="vehicle" dir="ltr" defaultValue={initial.vehicle} maxLength={20} />
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "שומר..." : submitLabel}</button>
    </form>
  );
}
