"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AREAS, areaOf } from "@/lib/nav";
import { Icon } from "./Icon";

/** The five areas, always one tap away. */
export function BottomBar() {
  const path = usePathname();
  const here = areaOf(path);
  if (!here) return null;
  return (
    <nav className="bottom-bar" aria-label="ניווט ראשי">
      <div>
        {AREAS.map((a) => (
          <Link key={a.key} href={a.href} className={a === here ? "here" : undefined} aria-current={a.href === path ? "page" : a === here ? "true" : undefined}>
            <Icon name={a.icon} />
            {a.title}
          </Link>
        ))}
      </div>
    </nav>
  );
}
