import { randomBytes } from "node:crypto";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { ZipWriter, groupForMail, splitZip } from "@/lib/accountant/zip";

async function build(files: Record<string, Uint8Array>, partSize: number) {
  const parts: Buffer[] = [];
  const zip = new ZipWriter(partSize, async (p, i) => { expect(i).toBe(parts.length); parts.push(Buffer.from(p)); });
  for (const [n, b] of Object.entries(files)) await zip.add(n, b);
  await zip.finish();
  expect(zip.parts).toBe(parts.length);
  return { parts, whole: Buffer.concat(parts), size: zip.size };
}

const files: Record<string, Uint8Array> = {
  "סיכום.xlsx": randomBytes(900),
  "מקור/ריק.pdf": new Uint8Array(0),
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`מקור/קבלה ${i}.jpg`, randomBytes(700 + i)])),
};

describe("the package zip", () => {
  it.each([64, 1000, 5000, 1_000_000])("gives back every file from pieces of %i bytes", async (partSize) => {
    const { parts, whole, size } = await build(files, partSize);
    expect(parts.every((p) => p.length <= partSize)).toBe(true);
    expect(size).toBe(whole.length);
    const back = unzipSync(whole);
    expect(Object.keys(back).sort()).toEqual(Object.keys(files).sort());
    for (const [n, b] of Object.entries(files)) expect(Buffer.from(back[n]).equals(Buffer.from(b))).toBe(true);
  });

  it("splits for mail into zips that open alone, with everything in and the sheet first", async () => {
    const { whole } = await build(files, 1_000_000);
    const s = splitZip(whole, 4000)!;
    expect(s.count).toBeGreaterThan(2);
    const all: string[] = [];
    for (let i = 0; i < s.count; i++) {
      const p = s.part(i);
      expect(p.length).toBeLessThanOrEqual(4000);
      expect(Buffer.from(s.part(i)).equals(Buffer.from(p))).toBe(true); // the same bytes on every try
      const open = unzipSync(p);
      if (i === 0) expect(Object.keys(open)).toContain("סיכום.xlsx");
      for (const [n, b] of Object.entries(open)) expect(Buffer.from(b).equals(Buffer.from(files[n]))).toBe(true);
      all.push(...Object.keys(open));
    }
    expect(all.sort()).toEqual(Object.keys(files).sort());
  });

  it("keeps a small package as it is, and says when one file is too large", async () => {
    const { whole } = await build(files, 1_000_000);
    expect(splitZip(whole, 1_000_000)!.part(0)).toBe(whole);
    expect(groupForMail([{ name: "a", size: 5000 }], 4000)).toBeNull();
  });
});
