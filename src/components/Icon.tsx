import type { IconName } from "@/lib/nav";

/** Line icons on a 24 by 24 grid. Always next to a text, so a screen reader skips them. */
const PATHS: Record<IconName, string> = {
  home: "M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6",
  money: "M3 6.5h18v11H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6.5 12v.1M17.5 12v.1",
  wheel: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4M3 12h7M14 12h7M12 14v7",
  megaphone: "M4 10v4h3l9 4V6l-9 4zM8 14.5V19h2.5v-3.5M19 9.5a4 4 0 0 1 0 5",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5a7.5 7.5 0 0 1 15 0",
  camera: "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4",
  receipt: "M6 3.5l2 1.5 2-1.5 2 1.5 2-1.5 2 1.5 2-1.5v17L16 19l-2 1.5-2-1.5-2 1.5L8 19l-2 1.5zM9 9.5h6M9 13.5h6",
  report: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  percent: "M18.5 5.5l-13 13M7.5 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M16.5 19a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  calendar: "M4 6h16v14H4zM4 10.5h16M8 3.5V7M16 3.5V7",
  package: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  chart: "M4 20h16M7 16v-4M12 16V6M17 16V9",
  pencil: "M4 20l1-4.5L16 4.5 19.5 8 8.5 19zM13.5 7l3.5 3.5",
  card: "M5 4h14v16H5zM8 9l1 1 2-2M8 15l1 1 2-2M13.5 9.5H16M13.5 15.5H16",
  chat: "M4 5h16v11h-8l-4.5 4v-4H4zM8 9h8M8 12.5h5",
  video: "M3.5 6.5h12v11h-12zM15.5 10.5l5-3v9l-5-3",
  share: "M6.5 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M17 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M17 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M8.7 10.8l6.1-3.5M8.7 13.2l6.1 3.5",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.7v.1",
};

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
