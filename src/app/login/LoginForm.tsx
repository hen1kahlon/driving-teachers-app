"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

function hebrewAuthError(message: string, mode: "signin" | "signup"): string {
  const m = message.toLowerCase();
  if (m.includes("banned")) return "החשבון הזה מושהה. הנתונים שמורים, ולפרטים אפשר לפנות לתמיכה.";
  if (m.includes("database error saving new user") || m.includes("signups are closed")) {
    return "ההרשמה עוד סגורה: האפליקציה בבנייה ופתוחה רק לחשבונות בדיקה.";
  }
  if (m.includes("invalid login credentials")) return "המייל או הסיסמה לא נכונים.";
  if (m.includes("already registered") || m.includes("already been registered")) return "המייל הזה כבר רשום. אפשר להיכנס.";
  if (m.includes("password")) return "הסיסמה צריכה להיות באורך 8 תווים לפחות.";
  if (m.includes("email not confirmed")) return "צריך לאשר את המייל קודם. בדוק/י את תיבת הדואר.";
  return mode === "signup" ? "ההרשמה לא הצליחה. נסה/י שוב." : "הכניסה לא הצליחה. נסה/י שוב.";
}

export function LoginForm({
  initialMode,
  googleEnabled,
  initialError,
}: {
  initialMode: "signin" | "signup";
  googleEnabled: boolean;
  initialError: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    const supabase = createClient();
    if (mode === "signup") {
      if (password.length < 8) {
        setError("הסיסמה צריכה להיות באורך 8 תווים לפחות.");
        setBusy(false);
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) setError(hebrewAuthError(error.message, mode));
      else if (!data.session) setInfo("שלחנו לך מייל לאישור. אחרי האישור אפשר להיכנס.");
      else router.replace("/onboarding");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(hebrewAuthError(error.message, mode));
      else router.replace("/home");
    }
    setBusy(false);
  }

  async function onGoogle() {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setError("הכניסה עם גוגל לא הצליחה. נסה/י שוב.");
  }

  return (
    <>
      <h1>{mode === "signup" ? "הרשמה" : "כניסה"}</h1>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => setMode("signup")}>
          הרשמה
        </button>
        <button type="button" role="tab" aria-selected={mode === "signin"} onClick={() => setMode("signin")}>
          כניסה
        </button>
      </div>

      {googleEnabled && (
        <>
          <button type="button" className="btn secondary" onClick={onGoogle}>
            המשך עם Google
          </button>
          <p className="muted" style={{ textAlign: "center", marginTop: 12 }}>או עם מייל</p>
        </>
      )}

      <form onSubmit={onSubmit} noValidate>
        <label htmlFor="email">מייל</label>
        <input id="email" type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="password">סיסמה</label>
        <input
          id="password"
          type="password"
          dir="ltr"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {mode === "signup" && <p className="muted">לפחות 8 תווים.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {info && <p className="ok" role="status">{info}</p>}
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "רגע..." : mode === "signup" ? "יצירת חשבון" : "כניסה"}
        </button>
        {mode === "signup" && (
          <p className="muted">
            אחרי ההרשמה נבקש לקרוא ולאשר את <Link href="/terms" target="_blank">התקנון</Link>. כאן כתוב <Link href="/privacy" target="_blank">איך שומרים על המידע שלך</Link>.
          </p>
        )}
      </form>
    </>
  );
}
