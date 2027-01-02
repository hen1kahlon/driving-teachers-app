"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { authFault, checkAuthForm, MIN_PASSWORD } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

export function NewPassword({ email }: { email: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const [found] = checkAuthForm("password", "", password);
    if (found) return setError(found.text);
    setBusy(true);
    setError(null);
    const { auth } = createClient();
    const { error } = await auth.updateUser({ password });
    if (error) {
      setError(authFault("password", error).text);
      return setBusy(false);
    }
    // Whoever knew the old password does not stay signed in on another device.
    await auth.signOut({ scope: "others" });
    router.replace("/home");
  }

  return (
    <form className="auth" onSubmit={onSubmit} noValidate>
      <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
      <label htmlFor="password">סיסמה חדשה</label>
      <PasswordInput id="password" autoComplete="new-password" required aria-invalid={Boolean(error)} aria-describedby="password-note" value={password} onChange={(e) => setPassword(e.target.value)} />
      <p id="password-note" className={error ? "error" : "muted"} role={error ? "alert" : undefined}>{error ?? `לפחות ${MIN_PASSWORD} תווים.`}</p>
      <button className="btn" type="submit" disabled={busy}>{busy ? "שומר..." : "שמירה וכניסה"}</button>
    </form>
  );
}
