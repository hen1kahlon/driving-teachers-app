import { TestBanner } from "@/components/TestBanner";
import { Tiles } from "@/components/Tiles";
import { area } from "@/lib/nav";

export const metadata = { title: "כספים" };

export default function MoneyPage() {
  return (
    <main>
      <TestBanner />
      <h1>כספים</h1>
      <Tiles tiles={area("money").tiles} />
    </main>
  );
}
