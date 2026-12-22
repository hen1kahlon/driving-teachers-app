"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Step = "loading" | "enroll" | "challenge" | "error";

export default function AdminMfaPage() {
  const [step, setStep] = useState<Step>("loading");
  const [factorId, setFactorId] = useState("");
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: factors, error } = await supabase.auth.mfa.listFactors();
      if (error) return setStep("error");
      const verified = factors.totp.find((f) => f.status === "verified");
      if (verified) {
        setFactorId(verified.id);
        return setStep("challenge");
      }
      // Remove a half-finished enrollment so a new one can start.
      for (const f of factors.all.filter((f) => f.status === "unverified")) await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error: e2 } = await supabase.auth.mfa.enroll({ factorType: "totp" });
      if (e2 || !data) return setStep("error");
      setFactorId(data.id);
      setQr(data.totp.qr_code);
      setSecret(data.totp.secret);
      setStep("enroll");
    })();
  }, []);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const supabase = createClient();
    const { data: ch, error: e1 } = await supabase.auth.mfa.challenge({ factorId });
    if (e1 || !ch) return setMsg("משהו השתבש. אפשר לנסות שוב.");
    const { error: e2 } = await supabase.auth.mfa.verify({ factorId, challengeId: ch.id, code: code.trim() });
    if (e2) return setMsg("הקוד לא נכון.");
    window.location.href = "/admin";
  }

  return (
    <main>
      <h1>אימות דו-שלבי למנהל</h1>
      {step === "loading" && <p className="muted">טוען…</p>}
      {step === "error" && <p className="error" role="alert">לא הצלחנו להתחיל את האימות.</p>}
      {step === "enroll" && (
        <div className="card">
          <p>סורקים את הקוד באפליקציית אימות (Google Authenticator או דומה), ומזינים את הקוד בן 6 הספרות.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="קוד QR להגדרת אימות" width={200} height={200} />
          <p className="muted" style={{ direction: "ltr" }}>{secret}</p>
        </div>
      )}
      {(step === "enroll" || step === "challenge") && (
        <form onSubmit={verify} className="card">
          <label>
            קוד מהאפליקציה
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          {msg && <p className="error" role="alert">{msg}</p>}
          <button className="btn" type="submit">אימות</button>
        </form>
      )}
    </main>
  );
}
