"use client";

import { useActionState } from "react";
import { SCOPES, SCOPE_HE, DURATIONS } from "@/lib/support/grant";
import { createSupportGrant, type CreateState } from "./actions";

export function CodeForm() {
  const [state, action, pending] = useActionState<CreateState, FormData>(createSupportGrant, {});
  if (state.code) {
    return (
      <div className="card" role="status">
        <p>הקוד שלך:</p>
        <p style={{ fontSize: "2rem", letterSpacing: "0.2em", direction: "ltr", textAlign: "center" }}>
          <strong>{state.code}</strong>
        </p>
        <p className="muted">מוסרים אותו לתמיכה בטלפון או בהודעה. הוא מוצג רק עכשיו, תקף 30 דקות ולשימוש אחד.</p>
        <a className="btn secondary" href="/support">סיום</a>
      </div>
    );
  }
  return (
    <form action={action} className="card">
      <fieldset>
        <legend>מה התמיכה תוכל לראות (קריאה בלבד)</legend>
        {SCOPES.map((s) => (
          <label key={s} style={{ display: "block" }}>
            <input type="checkbox" name="scope" value={s} defaultChecked={s === "expenses"} /> {SCOPE_HE[s]}
          </label>
        ))}
      </fieldset>
      <label>
        משך הגישה אחרי שהקוד הוזן{" "}
        <select name="minutes" defaultValue="30">
          {DURATIONS.map((d) => (
            <option key={d} value={d}>{d} דקות</option>
          ))}
        </select>
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn" type="submit" disabled={pending}>יצירת קוד לתמיכה</button>
    </form>
  );
}
