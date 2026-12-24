"use client";

import { useRouter } from "next/navigation";

export function Disconnect({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button
      className="btn secondary"
      onClick={async () => {
        if (!confirm("לנתק את החשבון? פוסטים מתוזמנים אליו יבוטלו.")) return;
        await fetch("/social/disconnect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
        router.refresh();
      }}
    >
      ניתוק
    </button>
  );
}
