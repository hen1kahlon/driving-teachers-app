// Simple, accurate-shape drawings of the most common road signs, as SVG (rendered to PNG by the worker).
// If the folder worker/assets/signs has a PNG with the sign's id (for example stop.png or speed_50.png), that
// official image is used instead: this lets the teacher's own sign board replace these drawings.
import type { SignId } from "./visuals";

const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">${inner}</svg>`;

export function signSvg(id: SignId): string {
  if (id === "stop") {
    const p = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const a = (Math.PI / 8) + (k * Math.PI) / 4;
      return `${(200 + 190 * Math.cos(a)).toFixed(1)},${(200 + 190 * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
    return wrap(`<polygon points="${p}" fill="#fff"/><polygon points="${p}" fill="#d00" transform="translate(200 200) scale(.93) translate(-200 -200)"/><text x="200" y="232" font-family="Heebo, DejaVu Sans, Arial" font-weight="700" font-size="92" fill="#fff" text-anchor="middle">עצור</text>`);
  }
  if (id === "yield") {
    return wrap(`<polygon points="200,370 20,60 380,60" fill="#fff" stroke="#d00" stroke-width="44" stroke-linejoin="round"/>`);
  }
  if (id === "no_entry") {
    return wrap(`<circle cx="200" cy="200" r="185" fill="#d00"/><rect x="70" y="165" width="260" height="70" rx="6" fill="#fff"/>`);
  }
  if (id === "crosswalk") {
    return wrap(`<rect x="15" y="15" width="370" height="370" rx="28" fill="#0a5ab4"/><polygon points="200,60 340,320 60,320" fill="#fff"/><polygon points="200,98 308,296 92,296" fill="#0a5ab4"/><circle cx="200" cy="170" r="22" fill="#fff"/><rect x="182" y="198" width="36" height="62" rx="12" fill="#fff"/>`);
  }
  const n = id.replace("speed_", "");
  return wrap(`<circle cx="200" cy="200" r="188" fill="#d00"/><circle cx="200" cy="200" r="142" fill="#fff"/><text x="200" y="${n.length === 3 ? 240 : 250}" font-family="Heebo, DejaVu Sans, Arial" font-weight="700" font-size="${n.length === 3 ? 108 : 138}" fill="#111" text-anchor="middle">${n}</text>`);
}
