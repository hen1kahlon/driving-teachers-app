"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";

export function Disconnect({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button
      className="btn secondary"
      onClick={async () => {
        if (!confirm("לנתק את החשבון? פוסטים מתוזמנים אליו יבוטלו.")) return;
        const db = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
        await db.from("social_accounts").delete().eq("id", id);
        router.refresh();
      }}
    >
      ניתוק
    </button>
  );
}
