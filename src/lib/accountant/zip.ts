import { crc32 } from "node:zlib";
import { unzipSync, zipSync } from "fflate";

/** Sizes are kept in 32 bits, here and in the database. About 500 of the largest files we accept. */
export const MAX_ZIP_BYTES = 2_000_000_000;
const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // fixed, so the same content always gives the same bytes

const bytes = (size: number, fields: [at: number, size: 2 | 4, value: number][]) => {
  const b = Buffer.alloc(size);
  for (const [at, n, v] of fields) if (n === 2) b.writeUInt16LE(v, at); else b.writeUInt32LE(v, at);
  return b;
};

/**
 * Writes one zip file in pieces, so a package of any size is built with little memory.
 * The files are stored as they are: photos and PDF files are already compressed.
 */
export class ZipWriter {
  private buffer: Uint8Array[] = [];
  private buffered = 0;
  private index: Buffer[] = [];
  size = 0;
  parts = 0;

  constructor(private readonly partSize: number, private readonly save: (part: Buffer, index: number) => Promise<void>) {}

  private async push(...chunks: Uint8Array[]) {
    for (const c of chunks) { this.buffer.push(c); this.buffered += c.length; this.size += c.length; }
    if (this.size > MAX_ZIP_BYTES) throw new Error("package_too_large");
    while (this.buffered >= this.partSize) await this.flush(this.partSize);
  }

  private async flush(length: number) {
    const all = Buffer.concat(this.buffer);
    this.buffer = [all.subarray(length)];
    this.buffered = all.length - length;
    await this.save(all.subarray(0, length), this.parts++);
  }

  async add(name: string, data: Uint8Array) {
    const n = Buffer.from(name, "utf8"), crc = crc32(data), at = this.size;
    // 0x0800: the name is UTF-8. Method 0: stored.
    const local = bytes(30, [[0, 4, 0x04034b50], [4, 2, 20], [6, 2, 0x0800], [12, 2, DATE], [14, 4, crc], [18, 4, data.length], [22, 4, data.length], [26, 2, n.length]]);
    this.index.push(bytes(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, 0x0800], [14, 2, DATE], [16, 4, crc], [20, 4, data.length], [24, 4, data.length], [28, 2, n.length], [42, 4, at]]), n);
    await this.push(local, n, data);
  }

  async finish() {
    const at = this.size, count = this.index.length / 2, index = Buffer.concat(this.index);
    if (count > 65_000) throw new Error("package_too_large");
    await this.push(index, bytes(22, [[0, 4, 0x06054b50], [8, 2, count], [10, 2, count], [12, 4, index.length], [16, 4, at]]));
    if (this.buffered) await this.flush(this.buffered);
  }
}

/** Which files go together so that each group stays under the limit. The summary sheet goes first. Null: one file alone is too large. */
export function groupForMail(files: { name: string; size: number }[], max: number): string[][] | null {
  const groups: string[][] = [];
  let used = Infinity;
  const isSheet = (n: string) => (n.endsWith(".xlsx") && !n.includes("/") ? 0 : 1);
  for (const f of [...files].sort((a, b) => isSheet(a.name) - isSheet(b.name))) {
    const size = f.size + 200 + 2 * Buffer.byteLength(f.name);
    if (size > max) return null;
    if (used + size > max) { groups.push([]); used = 0; }
    groups[groups.length - 1].push(f.name);
    used += size;
  }
  return groups;
}

/** Splits a finished package into complete zip files that each open alone. The same package always gives the same bytes. */
export function splitZip(zip: Uint8Array, max: number): { count: number; part: (i: number) => Uint8Array } | null {
  if (zip.length <= max) return { count: 1, part: () => zip };
  const list: { name: string; size: number }[] = [];
  unzipSync(zip, { filter: (f) => { list.push({ name: f.name, size: f.originalSize }); return false; } });
  const groups = groupForMail(list, max);
  if (!groups) return null;
  return {
    count: groups.length,
    part: (i) => {
      const want = new Set(groups[i]);
      return zipSync(unzipSync(zip, { filter: (f) => want.has(f.name) }), { level: 0, mtime: new Date(2026, 0, 1) });
    },
  };
}
