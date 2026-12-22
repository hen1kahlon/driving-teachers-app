"use client";

import { useRouter } from "next/navigation";

export function Approve({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button
      className="btn"
      onClick={async () => {
        await fetch("/videos/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
        router.refresh();
      }}
    >
      אישור הסרטון
    </button>
  );
}
