"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { authFault, checkAuthForm, MIN_PASSWORD, TAKEN, type AuthFault } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

type Mode = "signin" | "signup" | "forgot";
const TITLE: Record<Mode, string> = { signin: "כניסה", signup: "הרשמה", forgot: "שכחתי סיסמה" };
const ACTION: Record<Mode, string> = { signin: "כניסה", signup: "יצירת חשבון", forgot: "שליחת קישור למייל" };

export function LoginForm({
  initialMode,
  googleEnabled,
  initialError,
}: {
  initialMode: Mode;
  googleEnabled: boolean;
  initialError: string | null;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [faults, setFaults] = useState<AuthFault[]>(initialError ? [{ text: initialError }] : []);
  const [info, setInfo] = useState<string | null>(null);

  const of = (field?: "email" | "password") => faults.find((f) => f.field === field);

  // A message belongs to what was just tried, so it does not follow to another tab. The mail does.
  function go(next: Mode) {
    setMode(next);
    setFaults([]);
    setInfo(null);
    setPassword("");
  }

  function fail(found: AuthFault[]) {
    setFaults(found);
    setBusy(false);
    if (found[0]?.field) form.current?.querySelector<HTMLInputElement>(`#${found[0].field}`)?.focus();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setInfo(null);
    const found = checkAuthForm(mode, email, password);
    if (found.length) return fail(found);
    setBusy(true);
    setFaults([]);
    const { auth } = createClient();
    const mail = email.trim();
    const back = `${window.location.origin}/auth/callback`;

    if (mode === "forgot") {
      const { error } = await auth.resetPasswordForEmail(mail, { redirectTo: back });
      if (error) return fail([authFault(mode, error)]);
      setInfo("אם יש חשבון עם המייל הזה, נשלח אליו קישור לבחירת סיסמה חדשה. צריך לפתוח אותו כאן, באותו מכשיר ובאותו דפדפן. לא הגיע? כדאי לבדוק בדואר הזבל.");
    } else if (mode === "signup") {
      const { data, error } = await auth.signUp({ email: mail, password, options: { emailRedirectTo: back } });
      if (error) return fail([authFault(mode, error)]);
      // With mail confirmation on, an address that already has an account comes back without an error and without identities.
      if (!data.session && data.user?.identities?.length === 0) return fail([TAKEN]);
      if (data.session) return router.replace("/onboarding");
      setInfo("שלחנו לך מייל לאישור. אחרי האישור אפשר להיכנס.");
    } else {
      const { error } = await auth.signInWithPassword({ email: mail, password });
      if (error) return fail([authFault(mode, error)]);
      return router.replace("/home");
    }
    setBusy(false);
  }

  async function onGoogle() {
    setFaults([]);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setFaults([{ text: "הכניסה עם גוגל לא הצליחה. אפשר לנסות שוב." }]);
  }

  const message = (f: AuthFault | undefined, id: string) =>
    f && (
      <p className="error" role="alert" id={id}>
        {f.text}{" "}
        {f.next && f.next !== mode && <button type="button" className="inline" onClick={() => go(f.next!)}>{f.next === "signin" ? "לכניסה" : "שכחתי סיסמה"}</button>}
      </p>
    );

  return (
    <>
      <h1>{TITLE[mode]}</h1>
      {mode !== "forgot" && (
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => go("signup")}>
            הרשמה
          </button>
          <button type="button" role="tab" aria-selected={mode === "signin"} onClick={() => go("signin")}>
            כניסה
          </button>
        </div>
      )}

      {googleEnabled && mode !== "forgot" && (
        <>
          <button type="button" className="btn secondary" onClick={onGoogle}>
            המשך עם Google
          </button>
          <p className="muted" style={{ textAlign: "center", marginTop: 12 }}>או עם מייל</p>
        </>
      )}

      <form ref={form} className="auth" onSubmit={onSubmit} noValidate>
        {mode === "forgot" && <p className="muted">כותבים את המייל של החשבון, ונשלח אליו קישור לבחירת סיסמה חדשה.</p>}
        <label htmlFor="email">מייל</label>
        <input
          id="email"
          type="email"
          dir="ltr"
          placeholder="name@example.com"
          autoComplete="email"
          autoCapitalize="none"
          required
          aria-invalid={Boolean(of("email"))}
          aria-describedby={of("email") && "email-error"}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {message(of("email"), "email-error")}
        {mode !== "forgot" && (
          <>
            <label htmlFor="password">סיסמה</label>
            <PasswordInput
              key={mode}
              id="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              aria-invalid={Boolean(of("password"))}
              aria-describedby={of("password") && "password-error"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {message(of("password"), "password-error")}
            {mode === "signup" && !of("password") && <p className="muted">לפחות {MIN_PASSWORD} תווים.</p>}
          </>
        )}
        {message(of(), "form-error")}
        {info && <p className="ok" role="status">{info}</p>}
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "רגע..." : ACTION[mode]}
        </button>
        {mode === "signin" && !faults.some((f) => f.next === "forgot") && <button type="button" className="btn link" onClick={() => go("forgot")}>שכחתי סיסמה</button>}
        {mode === "forgot" && <button type="button" className="btn link" onClick={() => go("signin")}>חזרה לכניסה</button>}
        {mode === "signup" && (
          <p className="muted">
            אחרי ההרשמה נבקש לקרוא ולאשר את <Link href="/terms" target="_blank">התקנון</Link>. כאן כתוב <Link href="/privacy" target="_blank">איך שומרים על המידע שלך</Link>.
          </p>
        )}
      </form>
    </>
  );
}
