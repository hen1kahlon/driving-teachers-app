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

/** More letters than this do not fit in one line of the frame, so the group is shown in two lines. */
const LINE_CHARS = 22;
const HEBREW = /[\u0590-\u05FF]/;
const RTL_MARK = "\u200F";

/** The words of a group in one line, or in two when they are long. Holds positions in the group. */
export function captionLines(words: string[]): number[][] {
  const all = words.map((_, i) => i);
  const len = (ids: number[]) => ids.reduce((n, i) => n + words[i].length + 1, -1);
  if (words.length < 2 || len(all) <= LINE_CHARS) return [all];
  let cut = 1;
  for (let c = 2; c < words.length; c++) {
    if (Math.max(len(all.slice(0, c)), len(all.slice(c))) < Math.max(len(all.slice(0, cut)), len(all.slice(cut)))) cut = c;
  }
  return [all.slice(0, cut), all.slice(cut)];
}

export type EndCard = { name: string; city: string; phone: string };

export function buildAss(words: Word[], contentLength: number, style: StyleKey, end: EndCard, width = 1080, height = 1920): string {
  const look = LOOK[style];
  // Encoding -1 (last field of Cap and End) makes libass find the direction itself. With any other value the
  // coloured pieces are laid out from left to right, and a Hebrew sentence comes out in reverse order.
  const lines: string[] = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 2",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Cap,${look.font},${look.size},${look.base},${look.base},&H000000&,&H80000000&,1,0,0,0,100,100,0,0,${look.box ? 3 : 1},${look.outline},0,2,60,60,${Math.round(height * 0.22)},-1`,
    `Style: End,${look.font},84,&HFFFFFF&,&HFFFFFF&,&H000000&,&H00000000&,1,0,0,0,100,100,0,0,1,0,0,5,60,60,0,-1`,
    `Style: Shade,${look.font},20,&H30000000&,&H30000000&,&H000000&,&H000000&,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const groups = groupWords(words);
  groups.forEach((g, n) => {
    const text = g.map((x) => clean(x.w));
    const emoji = emojiFor(text.join(" "));
    const rtl = HEBREW.test(text.join(""));
    const rows = captionLines(text);
    const next = groups[n + 1]?.[0].s ?? Infinity; // the last word of a group must be gone before the next group shows up
    g.forEach((cur, i) => {
      const start = cur.s;
      const stop = i < g.length - 1 ? g[i + 1].s : Math.min(cur.e + 0.25, contentLength, next);
      const shown = rows.map((ids, r) => {
        const parts = ids.map((j) => `{\\c${j === i ? look.hi : look.base}}${text[j]}`);
        if (emoji && r === rows.length - 1) parts.push(emoji);
        // The mark makes the line run from right to left also when it starts with a number or an English word.
        return (rtl ? RTL_MARK : "") + parts.join(" ");
      });
      lines.push(`Dialogue: 0,${t(start)},${t(Math.max(stop, Math.min(start + 0.05, next)))},Cap,,0,0,0,,${shown.join("\\N")}`);
    });
  });
  const card = [clean(end.name), clean(end.city), clean(end.phone)].filter(Boolean).join("\\N");
  if (card) lines.push(`Dialogue: 1,${t(contentLength)},${t(contentLength + END_CARD_SECONDS)},Shade,,0,0,0,,{\\p1}m 0 0 l ${width} 0 ${width} ${height} 0 ${height}{\\p0}`);
  if (card) lines.push(`Dialogue: 2,${t(contentLength)},${t(contentLength + END_CARD_SECONDS)},End,,0,0,0,,${card}`);
  return lines.join("\n") + "\n";
}
