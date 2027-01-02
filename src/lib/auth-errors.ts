/** What went wrong in signing in, in words, and which field it belongs to. `next` is the way out that the screen offers. */
export type AuthFault = { field?: "email" | "password"; text: string; next?: "signin" | "forgot" };
export type AuthStep = "signin" | "signup" | "forgot" | "password";

export const MIN_PASSWORD = 8;
const SHORT = `הסיסמה קצרה מדי. צריך ${MIN_PASSWORD} תווים לפחות.`;
export const TAKEN: AuthFault = { field: "email", text: "כבר יש חשבון עם המייל הזה. אפשר להיכנס.", next: "signin" };

const FAILED: Record<AuthStep, string> = {
  signin: "הכניסה לא הצליחה. אפשר לנסות שוב בעוד רגע.",
  signup: "ההרשמה לא הצליחה. אפשר לנסות שוב בעוד רגע.",
  forgot: "המייל לא נשלח. אפשר לנסות שוב בעוד רגע.",
  password: "הסיסמה לא נשמרה. אפשר לנסות שוב בעוד רגע.",
};

/** What can be told before asking the server. An existing password is never judged by its length. */
export function checkAuthForm(step: AuthStep, email: string, password: string): AuthFault[] {
  const faults: AuthFault[] = [];
  if (step !== "password") {
    if (!email.trim()) faults.push({ field: "email", text: "צריך לכתוב מייל." });
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(email.trim())) faults.push({ field: "email", text: "המייל לא תקין. הוא צריך להיראות כך: name@example.com" });
  }
  if (step !== "forgot") {
    if (!password) faults.push({ field: "password", text: "צריך לכתוב סיסמה." });
    else if (step !== "signin" && password.length < MIN_PASSWORD) faults.push({ field: "password", text: SHORT });
  }
  return faults;
}

export function authFault(step: AuthStep, error: { code?: string; message?: string; status?: number; name?: string; reasons?: string[] }): AuthFault {
  const m = (error.message ?? "").toLowerCase();
  if (error.code === "user_banned" || m.includes("banned")) return { text: "החשבון הזה מושהה. הנתונים שמורים, ולפרטים אפשר לפנות לתמיכה." };
  if (error.code === "signup_disabled" || m.includes("database error saving new user") || m.includes("signups are closed")) {
    return { text: "ההרשמה עוד סגורה: האפליקציה בבנייה ופתוחה רק לחשבונות בדיקה." };
  }
  switch (error.code) {
    case "invalid_credentials":
      return { field: "password", text: "המייל או הסיסמה לא נכונים.", next: "forgot" };
    case "user_already_exists":
    case "email_exists":
      return TAKEN;
    case "email_address_invalid":
      return { field: "email", text: "המייל לא תקין. כדאי לבדוק שאין בו טעות." };
    case "email_address_not_authorized":
      return { field: "email", text: "אי אפשר עדיין לשלוח מייל לכתובת הזו." };
    case "email_not_confirmed":
      return { field: "email", text: "צריך קודם לאשר את המייל. שלחנו לך קישור לתיבת הדואר." };
    case "same_password":
      return { field: "password", text: "זאת הסיסמה הקודמת. צריך לבחור סיסמה אחרת." };
    case "weak_password":
      if (error.reasons?.includes("pwned")) return { field: "password", text: "הסיסמה הזו מוכרת וקלה לניחוש. צריך לבחור סיסמה אחרת." };
      if (error.reasons?.includes("characters")) return { field: "password", text: "הסיסמה צריכה לכלול גם אותיות וגם מספרים." };
      return { field: "password", text: SHORT };
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return { text: "היו יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות." };
    case "insufficient_aal":
      return { text: "בחשבון עם קוד אימות אי אפשר להחליף כאן סיסמה." };
  }
  if (error.name === "AuthRetryableFetchError") return { text: "אין חיבור לשרת. כדאי לבדוק את האינטרנט ולנסות שוב." };
  return { text: FAILED[step] };
}
