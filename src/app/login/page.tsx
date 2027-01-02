import { TestBanner } from "@/components/TestBanner";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "כניסה והרשמה" };

const ERRORS: Record<string, string> = {
  callback: "הכניסה לא הושלמה. קישור מהמייל צריך לפתוח באותו מכשיר ובאותו דפדפן שממנו ביקשת אותו.",
  expired: "הקישור מהמייל כבר לא בתוקף. אפשר לבקש קישור חדש.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ mode?: string; error?: string }> }) {
  const { mode, error } = await searchParams;
  return (
    <main>
      <TestBanner />
      <LoginForm
        initialMode={mode === "signup" || mode === "forgot" ? mode : "signin"}
        googleEnabled={process.env.NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED === "true"}
        initialError={(error && ERRORS[error]) || null}
      />
    </main>
  );
}
