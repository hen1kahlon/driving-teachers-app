"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** While something is being worked on in the background, the page asks again by itself. Put it on the page only for that time. */
export function AutoRefresh({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const ask = () => { if (document.visibilityState === "visible" && navigator.onLine) router.refresh(); };
    const timer = setInterval(ask, seconds * 1000);
    document.addEventListener("visibilitychange", ask); // back from another app: at once
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", ask); };
  }, [router, seconds]);
  return null;
}
