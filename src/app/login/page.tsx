import { TestBanner } from "@/components/TestBanner";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "כניסה והרשמה" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ mode?: string; error?: string }> }) {
  const { mode, error } = await searchParams;
  return (
    <main>
      <TestBanner />
      <LoginForm
        initialMode={mode === "signup" ? "signup" : "signin"}
        googleEnabled={process.env.NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED === "true"}
        initialError={error === "callback" ? "הכניסה לא הושלמה. נסה/י שוב." : null}
      />
    </main>
  );
}
