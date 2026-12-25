"use client";

import { useRouter } from "next/navigation";

export function DeleteVideo({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button
      className="btn secondary"
      onClick={async () => {
        if (!confirm("למחוק את הסרטון? אי אפשר לשחזר.")) return;
        const res = await fetch("/videos/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
        if (!res?.ok) alert("המחיקה נכשלה והסרטון עוד כאן. אפשר לנסות שוב.");
        router.refresh();
      }}
    >
      מחיקה
    </button>
  );
}
