"use client";

import { useRouter } from "next/navigation";

export function DeleteVideo({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button
      className="btn secondary"
      onClick={async () => {
        if (!confirm("למחוק את הסרטון? אי אפשר לשחזר.")) return;
        await fetch("/videos/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
        router.refresh();
      }}
    >
      מחיקה
    </button>
  );
}
