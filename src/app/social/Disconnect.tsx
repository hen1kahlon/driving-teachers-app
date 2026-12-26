"use client";

import { useRouter } from "next/navigation";

export function Disconnect({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button
      className="btn secondary"
      onClick={async () => {
        if (!confirm("לנתק את החשבון? פוסטים מתוזמנים אליו יבוטלו.")) return;
        const res = await fetch("/social/disconnect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
        if (!res?.ok) alert("הניתוק נכשל והחשבון עוד מחובר. אפשר לנסות שוב.");
        router.refresh();
      }}
    >
      ניתוק
    </button>
  );
}
