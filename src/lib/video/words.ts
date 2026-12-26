// Pure helpers for the editing pipeline. Times are in seconds.
export type Word = { w: string; s: number; e: number };

export const MAX_GAP = 0.6; // silence longer than this is cut
export const PAD = 0.12; // breathing room kept around speech
export const END_CARD_SECONDS = 3;

export type Segment = { from: number; to: number };

/** Parts of the original to keep: speech plus a little padding, long silences removed. */
export function keepSegments(words: Word[], duration: number): Segment[] {
  const sorted = [...words].filter((x) => x.e > x.s).sort((a, b) => a.s - b.s);
  if (!sorted.length) return [];
  const segs: Segment[] = [];
  let cur: Segment = { from: Math.max(0, sorted[0].s - PAD), to: Math.min(duration, sorted[0].e + PAD) };
  for (const x of sorted.slice(1)) {
    if (x.s - cur.to > MAX_GAP) {
      segs.push(cur);
      cur = { from: Math.max(cur.to, x.s - PAD), to: Math.min(duration, x.e + PAD) };
    } else {
      cur.to = Math.min(duration, Math.max(cur.to, x.e + PAD));
    }
  }
  segs.push(cur);
  return segs;
}

/** Words moved onto the new timeline after the cuts. Words outside every kept part are dropped. */
export function remapWords(words: Word[], segs: Segment[]): Word[] {
  const out: Word[] = [];
  let offset = 0;
  for (const seg of segs) {
    for (const x of words) {
      // The transcription may end the last word a moment after the video itself: it is shortened, not lost.
      if (x.s >= seg.from - 1e-6 && x.s < seg.to) out.push({ w: x.w, s: x.s - seg.from + offset, e: Math.min(x.e, seg.to) - seg.from + offset });
    }
    offset += seg.to - seg.from;
  }
  return out;
}

export const totalLength = (segs: Segment[]) => segs.reduce((a, s) => a + (s.to - s.from), 0);

/** Groups of 2 to 4 words shown together; a new group starts after a pause or at sentence end. */
export function groupWords(words: Word[]): Word[][] {
  const groups: Word[][] = [];
  let cur: Word[] = [];
  for (const x of words) {
    const prev = cur[cur.length - 1];
    const pause = prev ? x.s - prev.e > 0.35 : false;
    const ended = prev ? /[.?!]$/.test(prev.w) : false;
    if (cur.length && (cur.length >= 3 || pause || ended)) {
      groups.push(cur);
      cur = [];
    }
    cur.push(x);
  }
  if (cur.length) groups.push(cur);
  // A lone word at the end joins the previous group when that stays within 4.
  if (groups.length > 1 && groups[groups.length - 1].length === 1 && groups[groups.length - 2].length < 4) {
    const last = groups.pop()!;
    groups[groups.length - 1].push(...last);
  }
  return groups;
}

const EMOJI: [RegExp, string][] = [
  [/אופנוע|קטנוע|אופנועים/, "🏍️"],
  [/קסדה/, "⛑️"],
  [/רכב|מכונית|אוטומט/, "🚗"],
  [/רישיון|רשיון/, "🪪"],
  [/טסט|מבחן/, "✅"],
  [/שיעור|שיעורים|ללמוד|לימוד/, "📚"],
  [/כסף|מחיר|שקל|₪/, "💰"],
  [/מזל טוב|הצלחה|עברת|עבר/, "🎉"],
  [/זהירות|סכנה|בטיחות/, "⚠️"],
];

/** One emoji for a group, if a keyword shows up in it. */
export function emojiFor(text: string): string {
  for (const [re, e] of EMOJI) if (re.test(text)) return e;
  return "";
}
