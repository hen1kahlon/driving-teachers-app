/**
 * Smart scan, pure TypeScript: finds the paper in a photo, flattens it
 * (perspective correction) and evens out the lighting. Runs the same in the
 * phone's browser (preview) and on the server (the saved page), with no
 * outside library and nothing sent anywhere.
 */

export type Pt = { x: number; y: number };
/** Corners in order top-left, top-right, bottom-right, bottom-left, as fractions (0..1) of the image. */
export type Quad = [Pt, Pt, Pt, Pt];

export type Gray = { data: Uint8Array; width: number; height: number };

/** Luminance of an RGBA (or RGB) pixel buffer. */
export function toGray(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, channels = 4): Gray {
  const data = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += channels) {
    data[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return { data, width, height };
}

/** Nearest-neighbour downscale so the long edge is at most `maxEdge`. */
export function shrink(g: Gray, maxEdge: number): Gray {
  const s = Math.min(1, maxEdge / Math.max(g.width, g.height));
  if (s === 1) return g;
  const width = Math.max(1, Math.round(g.width * s));
  const height = Math.max(1, Math.round(g.height * s));
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(g.height - 1, Math.floor(y / s));
    for (let x = 0; x < width; x++) data[y * width + x] = g.data[sy * g.width + Math.min(g.width - 1, Math.floor(x / s))];
  }
  return { data, width, height };
}

function boxBlur(g: Gray, r: number): Gray {
  const { width: w, height: h } = g;
  const tmp = new Float32Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += g.data[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / (2 * r + 1);
      acc += g.data[y * w + Math.min(w - 1, x + r + 1)] - g.data[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = Math.round(acc / (2 * r + 1));
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return { data: out, width: w, height: h };
}

function otsu(data: Uint8Array): number {
  const hist = new Array<number>(256).fill(0);
  for (const v of data) hist[v]++;
  const total = data.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) (best = between), (threshold = t);
  }
  return threshold;
}

const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Area of a quad given in fractions (0..1), so 1 = the whole photo. */
export function quadArea(q: Quad): number {
  let a = 0;
  for (let i = 0; i < 4; i++) a += q[i].x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * q[i].y;
  return Math.abs(a) / 2;
}

export function isConvex(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const c = cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]);
    if (c === 0) return false;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

/** A sane quad: convex, inside the photo (small margin) and at least `minArea` of it. */
export function validQuad(q: unknown, minArea = 0.05): q is Quad {
  if (!Array.isArray(q) || q.length !== 4) return false;
  for (const p of q) {
    if (!p || typeof p.x !== "number" || typeof p.y !== "number" || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    if (p.x < -0.02 || p.x > 1.02 || p.y < -0.02 || p.y > 1.02) return false;
  }
  return isConvex(q as Quad) && quadArea(q as Quad) >= minArea;
}

/** Default frame when nothing is found: the photo with a small margin. */
export const FULL_FRAME: Quad = [
  { x: 0.05, y: 0.05 },
  { x: 0.95, y: 0.05 },
  { x: 0.95, y: 0.95 },
  { x: 0.05, y: 0.95 },
];

/**
 * Finds the receipt: the largest bright region (paper is lighter than the table),
 * then its four extreme corners. Returns null when no clear page stands out,
 * and the teacher places the corners by hand.
 */
export function detectQuad(input: Gray): Quad | null {
  const g = boxBlur(shrink(input, 480), 2);
  const { width: w, height: h, data } = g;
  const t = otsu(data);
  const bright = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) bright[i] = data[i] > t ? 1 : 0;

  // Largest 4-connected bright region.
  const label = new Int32Array(w * h).fill(-1);
  let bestId = -1, bestSize = 0;
  const stack: number[] = [];
  let id = 0;
  for (let start = 0; start < bright.length; start++) {
    if (!bright[start] || label[start] !== -1) continue;
    let size = 0;
    stack.push(start);
    label[start] = id;
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && bright[p - 1] && label[p - 1] === -1) (label[p - 1] = id), stack.push(p - 1);
      if (x < w - 1 && bright[p + 1] && label[p + 1] === -1) (label[p + 1] = id), stack.push(p + 1);
      if (y > 0 && bright[p - w] && label[p - w] === -1) (label[p - w] = id), stack.push(p - w);
      if (y < h - 1 && bright[p + w] && label[p + w] === -1) (label[p + w] = id), stack.push(p + w);
    }
    if (size > bestSize) (bestSize = size), (bestId = id);
    id++;
  }
  if (bestId < 0 || bestSize < w * h * 0.05) return null;

  // A region spilling over most of the frame is the table, not a page.
  let border = 0;
  for (let x = 0; x < w; x++) border += +(label[x] === bestId) + +(label[(h - 1) * w + x] === bestId);
  for (let y = 0; y < h; y++) border += +(label[y * w] === bestId) + +(label[y * w + w - 1] === bestId);
  if (border > (w + h) * 2 * 0.5) return null;

  let tl = { s: Infinity, x: 0, y: 0 }, br = { s: -Infinity, x: 0, y: 0 };
  let tr = { s: -Infinity, x: 0, y: 0 }, bl = { s: Infinity, x: 0, y: 0 };
  for (let p = 0; p < label.length; p++) {
    if (label[p] !== bestId) continue;
    const x = p % w, y = (p - x) / w;
    if (x + y < tl.s) tl = { s: x + y, x, y };
    if (x + y > br.s) br = { s: x + y, x, y };
    if (x - y > tr.s) tr = { s: x - y, x, y };
    if (x - y < bl.s) bl = { s: x - y, x, y };
  }
  const f = (c: { x: number; y: number }): Pt => ({ x: (c.x + 0.5) / w, y: (c.y + 0.5) / h });
  const q: Quad = [f(tl), f(tr), f(br), f(bl)];
  return validQuad(q, 0.05) ? q : null;
}

/** Solves the 3x3 homography that maps `from` points onto `to` points. */
function homography(from: Pt[], to: Pt[]): number[] {
  const a: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i], { x: u, y: v } = to[i];
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let pivot = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    [a[c], a[pivot]] = [a[pivot], a[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = a[r][c] / a[c][c];
      for (let j = c; j < 9; j++) a[r][j] -= k * a[c][j];
    }
  }
  return [...a.map((row, i) => row[8] / row[i]), 1];
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Output size for a flattened page: keeps the paper's proportions, long edge `maxEdge`. */
export function flatSize(q: Quad, width: number, height: number, maxEdge: number): { width: number; height: number } {
  const px = q.map((p) => ({ x: p.x * width, y: p.y * height }));
  const w = Math.max(dist(px[0], px[1]), dist(px[3], px[2]));
  const h = Math.max(dist(px[0], px[3]), dist(px[1], px[2]));
  const s = Math.min(maxEdge / Math.max(w, h), 1.5);
  return { width: Math.max(16, Math.round(w * s)), height: Math.max(16, Math.round(h * s)) };
}

/** Flattens the quad of a grayscale image into an upright rectangle (bilinear sampling). */
export function warpGray(src: Gray, q: Quad, out: { width: number; height: number }): Gray {
  const { width: W, height: H } = out;
  const corners = q.map((p) => ({ x: p.x * (src.width - 1), y: p.y * (src.height - 1) }));
  const m = homography(
    [{ x: 0, y: 0 }, { x: W - 1, y: 0 }, { x: W - 1, y: H - 1 }, { x: 0, y: H - 1 }],
    corners,
  );
  const data = new Uint8Array(W * H);
  const sw = src.width, sh = src.height, s = src.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = m[6] * x + m[7] * y + 1;
      const u = (m[0] * x + m[1] * y + m[2]) / d;
      const v = (m[3] * x + m[4] * y + m[5]) / d;
      const x0 = Math.max(0, Math.min(sw - 2, Math.floor(u)));
      const y0 = Math.max(0, Math.min(sh - 2, Math.floor(v)));
      const fx = Math.max(0, Math.min(1, u - x0)), fy = Math.max(0, Math.min(1, v - y0));
      const i = y0 * sw + x0;
      const top = s[i] + (s[i + 1] - s[i]) * fx;
      const bot = s[i + sw] + (s[i + sw + 1] - s[i + sw]) * fx;
      data[y * W + x] = Math.round(top + (bot - top) * fy);
    }
  }
  return { data, width: W, height: H };
}

/**
 * Evens out lighting and removes shadows: estimates the paper's brightness
 * around each point (ignoring the dark text) and divides it out, so the paper
 * turns white and the print stays dark. Then stretches the contrast.
 */
export function enhance(g: Gray): Gray {
  const { width: w, height: h } = g;
  const block = Math.max(4, Math.round(Math.max(w, h) / 60));
  const bw = Math.ceil(w / block), bh = Math.ceil(h / block);
  // Brightest value per block = local paper colour (text is darker).
  const small = new Uint8Array(bw * bh);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let m = 0;
      for (let y = by * block; y < Math.min(h, (by + 1) * block); y++) {
        for (let x = bx * block; x < Math.min(w, (bx + 1) * block); x++) m = Math.max(m, g.data[y * w + x]);
      }
      small[by * bw + bx] = m;
    }
  }
  const bg = boxBlur({ data: small, width: bw, height: bh }, 2).data;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1.001, Math.max(0, y / block - 0.5));
    const y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1.001, Math.max(0, x / block - 0.5));
      const x0 = Math.floor(fx), tx = fx - x0;
      const i = y0 * bw + x0;
      const b0 = bg[i] + (bg[Math.min(i + 1, bg.length - 1)] - bg[i]) * tx;
      const b1 = bg[Math.min(i + bw, bg.length - 1)] + (bg[Math.min(i + bw + 1, bg.length - 1)] - bg[Math.min(i + bw, bg.length - 1)]) * tx;
      const local = Math.max(24, b0 + (b1 - b0) * ty);
      const v = (g.data[y * w + x] / local) * 255;
      // Contrast: paper (>= ~225) to white, darker print pushed darker.
      const c = v >= 225 ? 255 : Math.max(0, ((v - 40) / 185) ** 1.4 * 255);
      out[y * w + x] = Math.round(Math.min(255, c));
    }
  }
  return { data: out, width: w, height: h };
}

/** Standard deviation of brightness among bright (paper) pixels: lower = more even lighting. */
export function paperUnevenness(g: Gray): number {
  let n = 0, sum = 0, sq = 0;
  const t = otsu(g.data);
  for (const v of g.data) if (v > t) (n++, (sum += v), (sq += v * v));
  if (!n) return 0;
  const mean = sum / n;
  return Math.sqrt(Math.max(0, sq / n - mean * mean));
}
