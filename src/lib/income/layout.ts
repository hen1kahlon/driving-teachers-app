import { labelKey, reverseVisual } from "./text";
import type { PdfPage, TextItem } from "./types";

export interface ColumnSpec<K extends string> {
  key: K;
  labels: string[];
  required?: boolean;
}

export interface Line {
  y: number;
  items: TextItem[];
}

/** Groups items whose baselines are within `tol` points into visual lines, top to bottom. */
export function groupLines(items: TextItem[], tol = 2.5): Line[] {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  const lines: Line[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(it.y - last.y) <= tol) last.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  return lines;
}

const center = (it: TextItem) => (it.x0 + it.x1) / 2;

function matchesLabel(text: string, labels: string[], reversed: boolean): boolean {
  const key = labelKey(reversed ? reverseVisual(text) : text);
  return labels.some((l) => labelKey(l) === key);
}

export interface HeaderMatch<K extends string> {
  y: number;
  columns: { key: K; x: number }[];
  reversed: boolean;
}

/**
 * Finds the table header on a page: the line that carries every required
 * column title. Also tells whether Hebrew is stored in visual (reversed) order.
 */
export function findHeader<K extends string>(page: PdfPage, spec: ColumnSpec<K>[]): HeaderMatch<K> | null {
  for (const reversed of [false, true]) {
    for (const line of groupLines(page.items)) {
      const columns: { key: K; x: number }[] = [];
      for (const col of spec) {
        const it = line.items.find((i) => matchesLabel(i.text, col.labels, reversed));
        if (it) columns.push({ key: col.key, x: center(it) });
      }
      const ok = spec.filter((c) => c.required).every((c) => columns.some((m) => m.key === c.key));
      if (ok) return { y: line.y, columns, reversed };
    }
  }
  return null;
}

export function documentHasHeader<K extends string>(pages: PdfPage[], spec: ColumnSpec<K>[]): boolean {
  return pages.some((p) => findHeader(p, spec) !== null);
}

/** Assigns an item to the nearest column by horizontal center. */
export function columnOf<K extends string>(item: TextItem, header: HeaderMatch<K>): K {
  const c = center(item);
  let best = header.columns[0];
  for (const col of header.columns) if (Math.abs(col.x - c) < Math.abs(best.x - c)) best = col;
  return best.key;
}

/** Joins the pieces of one cell: top line first, right to left within a line. */
export function cellText(items: TextItem[], reversed: boolean): string {
  const lines = groupLines(items, 2);
  return lines
    .map((l) =>
      [...l.items]
        .sort((a, b) => b.x0 - a.x0)
        .map((i) => (reversed ? reverseVisual(i.text) : i.text))
        .join(" "),
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Row<K extends string> {
  page: number;
  y: number;
  cells: Partial<Record<K, string>>;
}

const FOOTER = /עמוד|הופק|סוף הפלט|מסמך ממוחשב/;
const SUMMARY = /סה"?כ/;

/**
 * Splits one page of a table into records. A record starts at every line whose
 * anchor cell matches `isAnchor`. Text that wrapped onto an extra line (above or
 * below) joins the record whose anchor line is nearest.
 * Returns the rows and, if present on this page, the summary row cells.
 */
export function readTable<K extends string>(
  page: PdfPage,
  pageNo: number,
  header: HeaderMatch<K>,
  anchor: K,
  isAnchor: (text: string) => boolean,
): { rows: Row<K>[]; summary: Partial<Record<K, string>> | null } {
  const below = page.items.filter((i) => i.y > header.y + 2);
  const lines = groupLines(below);

  let endY = page.height + 1;
  let summary: Partial<Record<K, string>> | null = null;
  for (const line of lines) {
    const text = line.items.map((i) => (header.reversed ? reverseVisual(i.text) : i.text)).join(" ");
    if (SUMMARY.test(text)) {
      endY = line.y - 2;
      const cells: Partial<Record<K, string[]>> = {};
      for (const it of line.items) {
        if (SUMMARY.test(it.text) || SUMMARY.test(reverseVisual(it.text))) continue;
        (cells[columnOf(it, header)] ??= []).push(it.text);
      }
      summary = Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, (v as string[]).join(" ")])) as Partial<
        Record<K, string>
      >;
      break;
    }
    if (FOOTER.test(text) && line.y > page.height * 0.8) {
      endY = line.y - 2;
      break;
    }
  }

  const tableItems = below.filter((i) => i.y < endY);
  const anchors: number[] = [];
  for (const line of groupLines(tableItems)) {
    const a = line.items.filter((i) => columnOf(i, header) === anchor);
    if (a.length && isAnchor(cellText(a, header.reversed))) anchors.push(line.y);
  }
  if (!anchors.length) return { rows: [], summary };

  const gaps = anchors.slice(1).map((y, i) => y - anchors[i]);
  const pitch = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 20;

  const buckets = anchors.map(() => new Map<K, TextItem[]>());
  for (const it of tableItems) {
    let best = -1;
    let bestD = Infinity;
    anchors.forEach((ay, idx) => {
      const d = Math.abs(it.y - ay);
      if (d < bestD) {
        bestD = d;
        best = idx;
      }
    });
    if (best < 0 || bestD > pitch * 0.75) continue;
    const key = columnOf(it, header);
    const list = buckets[best].get(key) ?? [];
    list.push(it);
    buckets[best].set(key, list);
  }

  const rows: Row<K>[] = buckets.map((b, idx) => {
    const cells: Partial<Record<K, string>> = {};
    for (const [k, its] of b) cells[k] = cellText(its, header.reversed);
    return { page: pageNo, y: anchors[idx], cells };
  });
  return { rows, summary };
}

/** Text of everything above the table header on the first page (title, teacher, period). */
export function headerText(page: PdfPage, headerY: number, reversed: boolean): string {
  return groupLines(page.items.filter((i) => i.y < headerY - 2))
    .map((l) => cellText(l.items, reversed))
    .join("\n");
}
