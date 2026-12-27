import { TestBanner } from "@/components/TestBanner";
import { Tiles } from "@/components/Tiles";
import { area } from "@/lib/nav";

export const metadata = { title: "שיווק" };

export default function MarketingPage() {
  return (
    <main>
      <TestBanner />
      <h1>שיווק</h1>
      <Tiles tiles={area("marketing").tiles} />
      <p className="muted">שום דבר לא מתפרסם בלי אישור שלך.</p>
    </main>
  );
}
