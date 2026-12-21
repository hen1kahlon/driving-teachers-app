/**
 * Server side of the smart scan: flattens and cleans the teacher's photo with
 * the corners they confirmed. Local only (sharp + geometry.ts). The original
 * photo is kept separately, unchanged.
 */
import sharp from "sharp";
import { targetSize } from "../expenses/split";
import { detectQuad, enhance, flatSize, toGray, validQuad, warpGray, type Quad } from "./geometry";

const WORK_EDGE = 2400; // the photo is processed at most this size (a 12MP photo is 4032 px)
const FLAT_EDGE = 2000;

export type ScanResult = { jpeg: Buffer; quad: Quad; detected: boolean };

export async function processScanPhoto(original: Uint8Array, corners: Quad | null): Promise<ScanResult> {
  const { data, info } = await sharp(original, { failOn: "error", limitInputPixels: 80_000_000 })
    .rotate() // same orientation the phone showed
    .resize({ width: WORK_EDGE, height: WORK_EDGE, fit: "inside", withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const gray = toGray(data, info.width, info.height, info.channels);
  let quad: Quad | null = corners && validQuad(corners) ? corners : null;
  const detected = !quad;
  quad ??= detectQuad(gray) ?? [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const flat = enhance(warpGray(gray, quad, flatSize(quad, gray.width, gray.height, FLAT_EDGE)));
  const size = targetSize(flat.width, flat.height);
  const jpeg = await sharp(Buffer.from(flat.data), { raw: { width: flat.width, height: flat.height, channels: 1 } })
    .resize(size.width, size.height, { fit: "fill" })
    .sharpen({ sigma: 0.8 })
    .jpeg({ quality: 85 })
    .toBuffer();
  return { jpeg, quad, detected };
}
