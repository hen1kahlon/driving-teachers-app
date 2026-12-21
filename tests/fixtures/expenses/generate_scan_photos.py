#!/usr/bin/env python3
"""
INVENTED phone photos of receipts for the smart-scan tests (stage 1ד part B):
taken at an angle, with a shadow across the paper, on a table.
The true paper corners are written to scan-corners.json so tests can check the
page detection. Every name and number is made up; never add a real receipt here.

Run from the repository root:
    python3 tests/fixtures/expenses/generate_scan_photos.py
"""
import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from generate_fake_expenses import car_wash_receipt, parts_store_receipt, jpeg_bytes  # noqa: E402

W, H = 1512, 2016  # a phone photo at half resolution, portrait


def perspective_coeffs(dst, src):
    """Coefficients for PIL's PERSPECTIVE transform: maps output points dst to input points src."""
    import numpy as np  # only needed here

    rows = []
    for (x, y), (u, v) in zip(dst, src):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    a = np.array(rows, dtype=float)
    b = np.array([c for p in src for c in p], dtype=float)
    return list(np.linalg.solve(a, b))


def table(seed, base):
    rnd = random.Random(seed)
    img = Image.new("RGB", (W, H), base)
    px = img.load()
    for _ in range(40000):
        x, y = rnd.randrange(W), rnd.randrange(H)
        v = rnd.randint(-22, 22)
        r, g, b = px[x, y]
        px[x, y] = (max(0, min(255, r + v)), max(0, min(255, g + v)), max(0, min(255, b + v)))
    # wood-like stripes
    d = ImageDraw.Draw(img)
    for y in range(0, H, 37):
        d.line((0, y + rnd.randint(-6, 6), W, y + rnd.randint(-6, 6)), fill=tuple(max(0, c - 14) for c in base), width=3)
    return img.filter(ImageFilter.GaussianBlur(1.5))


def shoot(paper, corners, seed, base, shadow):
    """Places `paper` so its corners land on `corners` (TL, TR, BR, BL), adds a shadow and noise."""
    bg = table(seed, base)
    pw, ph = paper.size
    src = [(0, 0), (pw, 0), (pw, ph), (0, ph)]
    coeffs = perspective_coeffs(corners, src)
    warped = paper.convert("RGBA").transform((W, H), Image.PERSPECTIVE, coeffs, Image.BICUBIC, fillcolor=(0, 0, 0, 0))
    bg.paste(warped, (0, 0), warped)
    if shadow:
        # a soft hand/phone shadow across one side
        mask = Image.new("L", (W, H), 0)
        ImageDraw.Draw(mask).polygon(shadow, fill=110)
        mask = mask.filter(ImageFilter.GaussianBlur(60))
        dark = Image.eval(bg, lambda v: int(v * 0.45))
        bg = Image.composite(dark, bg, mask)
    return bg.filter(ImageFilter.GaussianBlur(0.7))


def main():
    out = {}
    parts, parts_exp = parts_store_receipt()
    c1 = [(430, 330), (1150, 400), (1210, 1690), (340, 1640)]
    img1 = shoot(parts, c1, seed=11, base=(92, 70, 52), shadow=[(0, 900), (900, 1250), (900, H), (0, H)])
    (HERE / "scan-parts-angle-FAKE.jpg").write_bytes(jpeg_bytes(img1, 88))
    out["scan-parts-angle-FAKE.jpg"] = {"corners": c1, "expected": parts_exp}

    wash, wash_exp = car_wash_receipt()
    c2 = [(520, 520), (1080, 470), (1180, 1500), (420, 1560)]
    img2 = shoot(wash, c2, seed=12, base=(60, 64, 72), shadow=[(900, 0), (W, 0), (W, H), (1050, H)])
    (HERE / "scan-wash-shadow-FAKE.jpg").write_bytes(jpeg_bytes(img2, 88))
    out["scan-wash-shadow-FAKE.jpg"] = {"corners": c2, "expected": wash_exp}

    (HERE / "scan-corners.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("written:", ", ".join(out))


if __name__ == "__main__":
    main()
