// Builds an ASS subtitle file: 2-4 words at a time, the spoken word in a bright
// colour, plus an end card with the teacher's name, city and phone.
import { emojiFor, END_CARD_SECONDS, groupWords, type Word } from "./words";
import type { STYLES } from "./rules";

type StyleKey = keyof typeof STYLES;

// ASS colours are &HBBGGRR&.
const LOOK: Record<StyleKey, { font: string; size: number; base: string; hi: string; outline: number; box: boolean }> = {
  clean: { font: "Heebo", size: 64, base: "&HFFFFFF&", hi: "&H00D7FF&", outline: 4, box: false },
  colorful: { font: "Heebo", size: 72, base: "&HFFFFFF&", hi: "&HFF5EC8&", outline: 5, box: false },
  minimal: { font: "Heebo", size: 56, base: "&HFFFFFF&", hi: "&HFFFFFF&", outline: 3, box: true },
};

const t = (sec: number) => {
  const c = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(c / 360000), m = Math.floor((c % 360000) / 6000), s = Math.floor((c % 6000) / 100), cs = c % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
};
// Characters with a meaning inside ASS must not come from the transcript.
const clean = (x: string) => x.replace(/[{}\\\r\n]/g, "").trim();

export type EndCard = { name: string; city: string; phone: string };

export function buildAss(words: Word[], contentLength: number, style: StyleKey, end: EndCard, width = 1080, height = 1920): string {
  const look = LOOK[style];
  const lines: string[] = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Cap,${look.font},${look.size},${look.base},${look.base},&H000000&,&H80000000&,1,0,0,0,100,100,0,0,${look.box ? 3 : 1},${look.outline},0,2,60,60,${Math.round(height * 0.22)},1`,
    `Style: End,${look.font},84,&HFFFFFF&,&HFFFFFF&,&H000000&,&HB0000000&,1,0,0,0,100,100,0,0,3,28,0,5,60,60,0,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  for (const g of groupWords(words)) {
    const emoji = emojiFor(g.map((x) => x.w).join(" "));
    g.forEach((cur, i) => {
      const start = cur.s;
      const stop = i < g.length - 1 ? g[i + 1].s : Math.min(cur.e + 0.25, contentLength);
      const text = g
        .map((x, j) => (j === i ? `{\\c${look.hi}}${clean(x.w)}{\\c${look.base}}` : clean(x.w)))
        .join(" ");
      lines.push(`Dialogue: 0,${t(start)},${t(Math.max(stop, start + 0.05))},Cap,,0,0,0,,${text}${emoji && i === 0 ? ` ${emoji}` : ""}`);
    });
  }
  const card = [clean(end.name), clean(end.city), clean(end.phone)].filter(Boolean).join("\\N");
  if (card) lines.push(`Dialogue: 1,${t(contentLength)},${t(contentLength + END_CARD_SECONDS)},End,,0,0,0,,${card}`);
  return lines.join("\n") + "\n";
}
