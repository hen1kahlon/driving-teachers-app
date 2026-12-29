"use client";

import { useActionState } from "react";
import { acceptTerms, type AcceptState } from "./actions";

export function AcceptForm({ version }: { version: string }) {
  const [state, act, pending] = useActionState<AcceptState, FormData>(acceptTerms, {});
  return (
    <form action={act} className="card" noValidate>
      <h2 style={{ marginTop: 0 }}>אישור וחתימה</h2>
      <input type="hidden" name="version" value={version} />
      <label htmlFor="signedName">שם מלא</label>
      <input id="signedName" name="signedName" autoComplete="name" maxLength={80} defaultValue={state.name} />
      <label className="check"><input type="checkbox" name="agree" defaultChecked={state.agreed} /> קראתי את התקנון ואני מסכים/ה לו</label>
      <p className="muted">נשמור את השם, את התאריך והשעה ואת הנוסח שאישרת.</p>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "רגע..." : "אישור והמשך"}</button>
    </form>
  );
}
