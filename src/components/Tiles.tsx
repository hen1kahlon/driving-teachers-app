import Link from "next/link";
import type { Tile } from "@/lib/nav";
import { Icon } from "./Icon";

export function Tiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="tiles">
      {tiles.map((t) => (
        <Link key={t.href} className="tile" href={t.href}><Icon name={t.icon} />{t.title}</Link>
      ))}
    </div>
  );
}
