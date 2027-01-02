"use client";

import { useState } from "react";

/** A password field with a button that shows what was typed. */
export function PasswordInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="private">
      <input {...props} type={shown ? "text" : "password"} dir="ltr" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" aria-label={shown ? "הסתרת הסיסמה" : "הצגת הסיסמה"} onClick={() => setShown(!shown)}>{shown ? "הסתרה" : "הצגה"}</button>
    </div>
  );
}
