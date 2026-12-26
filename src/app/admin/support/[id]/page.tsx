import Link from "next/link";
import { notFound } from "next/navigation";
import { TestBanner } from "@/components/TestBanner";
import { SCOPE_HE } from "@/lib/support/grant";
import { requireSupportAccess } from "@/lib/support/service";
import { requireAdmin } from "../../guard";
import { endSupportSession } from "../../actions";

export const metadata = { title: "גישת תמיכה" };

export default async function SupportHub({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  const grant = await requireSupportAccess(id);
  if (!grant) notFound();
  const until = new Date(grant.accessExpiresAt).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });
  return (
    <main>
      <TestBanner />
      <h1>גישת תמיכה</h1>
      <p className="notice">קריאה בלבד, בהסכמת המורה, עד {until}. המורה רואה כל צפייה ביומן שלו ויכול לבטל בכל רגע.</p>
      <div className="card">
        {grant.scopes.map((s) => (
          <div className="row" key={s}>
            <Link href={`/admin/support/${id}/${s}`}>{SCOPE_HE[s]}</Link>
          </div>
        ))}
      </div>
      <form action={endSupportSession}>
        <input type="hidden" name="id" value={id} />
        <button className="btn secondary" type="submit">סיום הגישה</button>
      </form>
    </main>
  );
}
