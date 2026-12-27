/** The teacher's areas: the bar at the bottom and the tiles are built from this one list. */
export type IconName =
  | "home" | "money" | "wheel" | "megaphone" | "person"
  | "camera" | "receipt" | "report" | "percent" | "calendar" | "package" | "chart"
  | "pencil" | "card" | "chat" | "video" | "share" | "star" | "help";

export type Tile = { href: string; title: string; icon: IconName };
export type Area = { key: "home" | "money" | "lesson" | "marketing" | "me"; href: string; title: string; icon: IconName; tiles: Tile[] };

export const AREAS: Area[] = [
  { key: "home", href: "/home", title: "בית", icon: "home", tiles: [] },
  {
    key: "money", href: "/money", title: "כספים", icon: "money", tiles: [
      { href: "/expenses/scan", title: "צילום קבלה", icon: "camera" },
      { href: "/income", title: "דוחות הכנסות", icon: "report" },
      { href: "/expenses", title: "קבלות והוצאות", icon: "receipt" },
      { href: "/deadlines", title: "מועדי דיווח", icon: "calendar" },
      { href: "/vat", title: "דוח המע\"מ שלי", icon: "percent" },
      { href: "/accountant", title: "חבילה לרואה החשבון", icon: "package" },
      { href: "/report", title: "איך העסק שלי", icon: "chart" },
    ],
  },
  {
    key: "lesson", href: "/aids", title: "לשיעור", icon: "wheel", tiles: [
      { href: "/aids/board", title: "לוח ציור", icon: "pencil" },
      { href: "/lessons", title: "משימות לימוד", icon: "card" },
    ],
  },
  {
    key: "marketing", href: "/marketing", title: "שיווק", icon: "megaphone", tiles: [
      { href: "/leads", title: "פניות של תלמידים", icon: "chat" },
      { href: "/videos", title: "סרטונים", icon: "video" },
      { href: "/social", title: "חיבור רשתות", icon: "share" },
    ],
  },
  {
    key: "me", href: "/me", title: "אני", icon: "person", tiles: [
      { href: "/profile", title: "הפרופיל שלי", icon: "person" },
      { href: "/plan", title: "החבילה שלי", icon: "star" },
      { href: "/support", title: "עזרה מהתמיכה", icon: "help" },
    ],
  },
];

export const area = (key: Area["key"]): Area => AREAS.find((a) => a.key === key)!;

const inside = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

/** The area a screen belongs to. Null where the bar must not appear: visitors, sign-up and the admin. */
export function areaOf(path: string): Area | null {
  return AREAS.find((a) => inside(path, a.href) || a.tiles.some((t) => inside(path, t.href))) ?? null;
}
