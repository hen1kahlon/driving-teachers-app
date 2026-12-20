#!/usr/bin/env python3
"""
Generates INVENTED Hebrew expense documents for tests and for the OCR model comparison.

Every business name, number, vehicle plate and amount here is made up.
Never put a real receipt or invoice in this folder.

Run from the repository root:
    python3 tests/fixtures/expenses/generate_fake_expenses.py
Needs Pillow built with libraqm (for right-to-left Hebrew) and the DejaVu fonts.
"""
import io
import json
import random
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, features

OUT = Path(__file__).resolve().parent
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_M = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"

assert features.check("raqm"), "Pillow needs libraqm for Hebrew"


def font(size, bold=False, mono=False):
    return ImageFont.truetype(FONT_M if mono else FONT_B if bold else FONT, size)


class Paper:
    """A simple receipt: lines drawn right to left, top to bottom."""

    def __init__(self, width, height, bg=(252, 251, 246)):
        self.img = Image.new("RGB", (width, height), bg)
        self.d = ImageDraw.Draw(self.img)
        self.w = width
        self.y = 30
        self.margin = 28

    def line(self, text, size=26, bold=False, align="right", gap=10):
        f = font(size, bold)
        base = self.y + size  # baseline anchors keep Hebrew and digits on the same line
        if align == "right":
            self.d.text((self.w - self.margin, base), text, font=f, fill=(25, 25, 25), anchor="rs", direction="rtl")
        elif align == "center":
            self.d.text((self.w // 2, base), text, font=f, fill=(25, 25, 25), anchor="ms", direction="rtl")
        self.y += size + gap

    def pair(self, label, value, size=26, bold=False):
        """Label on the right, value on the left (as on Israeli receipts)."""
        f = font(size, bold)
        base = self.y + size
        self.d.text((self.w - self.margin, base), label, font=f, fill=(25, 25, 25), anchor="rs", direction="rtl")
        self.d.text((self.margin, base), value, font=f, fill=(25, 25, 25), anchor="ls")
        self.y += size + 10

    def rule(self, dashed=True):
        y = self.y + 4
        if dashed:
            for x in range(self.margin, self.w - self.margin, 14):
                self.d.line((x, y, x + 7, y), fill=(60, 60, 60), width=2)
        else:
            self.d.line((self.margin, y, self.w - self.margin, y), fill=(60, 60, 60), width=2)
        self.y += 18

    def space(self, n=12):
        self.y += n

    def crop(self):
        return self.img.crop((0, 0, self.w, min(self.img.height, self.y + 40)))


def photograph(paper_img, seed, angle, bg=(118, 104, 88), light=1.0, blur=0.0, size=(1200, 1600)):
    """Places the paper on a table, rotates it a little and adds noise, like a phone photo."""
    rnd = random.Random(seed)
    canvas = Image.new("RGB", size, bg)
    # table texture
    px = canvas.load()
    for _ in range(9000):
        x, y = rnd.randrange(size[0]), rnd.randrange(size[1])
        v = rnd.randint(-18, 18)
        r, g, b = px[x, y]
        px[x, y] = (max(0, min(255, r + v)), max(0, min(255, g + v)), max(0, min(255, b + v)))
    canvas = canvas.filter(ImageFilter.GaussianBlur(1.2))
    p = paper_img.convert("RGBA").rotate(angle, expand=True, resample=Image.BICUBIC, fillcolor=(0, 0, 0, 0))
    scale = min((size[0] - 160) / p.width, (size[1] - 160) / p.height, 1.6)
    p = p.resize((int(p.width * scale), int(p.height * scale)), Image.LANCZOS)
    ox = (size[0] - p.width) // 2 + rnd.randint(-30, 30)
    oy = (size[1] - p.height) // 2 + rnd.randint(-30, 30)
    canvas.paste(p, (ox, oy), p)
    if light != 1.0:
        canvas = Image.eval(canvas, lambda v: max(0, min(255, int(v * light))))
    # uneven lighting: darker toward one corner
    shade = Image.linear_gradient("L").resize(size).rotate(rnd.choice([30, 120, 210, 300]))
    canvas = Image.composite(canvas, Image.eval(canvas, lambda v: int(v * 0.82)), shade.point(lambda v: 150 + v // 3))
    if blur:
        canvas = canvas.filter(ImageFilter.GaussianBlur(blur))
    return canvas


def jpeg_bytes(img, quality=82):
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=quality)
    return buf.getvalue()


# ---------------------------------------------------------------- documents

def fuel_receipt(date, time, liters, price, vehicle, receipt_no, txn_no, pump):
    total = round(liters * price, 2)
    vat = round(total * 18 / 118, 2)
    p = Paper(620, 1300)
    p.line("דלק הדוגמה בע\"מ", 34, True, "center")
    p.line("תחנת צומת הבדיה, כביש 0", 24, align="center")
    p.line("ח.פ 000000034", 24, align="center")
    p.rule()
    p.line("חשבונית מס / קבלה", 28, True, "center")
    p.pair("מס' קבלה:", str(receipt_no))
    p.pair("תאריך:", date)
    p.pair("שעה:", time)
    p.pair("משאבה:", str(pump))
    p.rule()
    p.pair("מוצר:", "95 נטול", 26)
    p.pair("כמות (ליטר):", f"{liters:.2f}")
    p.pair("מחיר לליטר:", f"{price:.2f}")
    p.rule()
    p.pair("סה\"כ לתשלום:", f"{total:,.2f}", 30, True)
    p.pair("מתוכו מע\"מ 18%:", f"{vat:,.2f}")
    p.rule()
    p.pair("מס' רכב:", vehicle)
    p.pair("אמצעי תשלום:", "אשראי ****0000")
    p.pair("מס' עסקה:", str(txn_no))
    p.space()
    p.line("תודה ונסיעה בטוחה", 24, align="center")
    p.line("מסמך לדוגמה בלבד - לא אמיתי", 20, align="center")
    expected = {
        "document_type": "tax_invoice_receipt",
        "vendor_name": "דלק הדוגמה בע\"מ",
        "vendor_business_id": "000000034",
        "date": "-".join(reversed(date.split("/"))),
        "time": time,
        "total_amount": total,
        "vat_amount": vat,
        "invoice_number": str(receipt_no),
        "transaction_number": str(txn_no),
        "category": "fuel",
        "vehicle_number": vehicle,
    }
    return p.crop(), expected


def supplier_invoice():
    p = Paper(1000, 1400, bg=(255, 255, 255))
    p.line("מוסך הדוגמה בע\"מ", 40, True)
    p.line("רחוב הבדיה 1, עיר לדוגמה | ח.פ 000000042", 24)
    p.line("טלפון 00-0000000", 24)
    p.rule(False)
    p.line("חשבונית מס מס' 10234", 34, True, "center")
    p.line("מקור", 22, align="center")
    p.space()
    p.pair("לכבוד:", "")
    p.line("בית ספר לנהיגה לדוגמה, עוסק מורשה 000000018", 26)
    p.pair("תאריך:", "20/11/2026")
    p.rule(False)
    p.pair("תיאור", "סכום", 26, True)
    p.rule()
    p.pair("רפידות בלמים קדמיות", "380.00")
    p.pair("החלפת שמן ומסנן", "220.00")
    p.rule()
    p.pair("סה\"כ לפני מע\"מ:", "600.00")
    p.pair("מע\"מ 18%:", "108.00")
    p.pair("סה\"כ לתשלום:", "708.00", 32, True)
    p.space(30)
    p.line("שולם בהעברה בנקאית. מסמך לדוגמה בלבד - לא אמיתי.", 22)
    expected = {
        "document_type": "tax_invoice",
        "vendor_name": "מוסך הדוגמה בע\"מ",
        "vendor_business_id": "000000042",
        "date": "2026-11-20",
        "time": None,
        "total_amount": 708.00,
        "vat_amount": 108.00,
        "amount_before_vat": 600.00,
        "invoice_number": "10234",
        "transaction_number": None,
        "category": "parts",
        "vehicle_number": None,
        "customer_business_ids": ["000000018"],
    }
    return p.crop(), expected


def insurance_receipt():
    p = Paper(1000, 1200, bg=(255, 255, 255))
    p.line("ביטוח לדוגמה בע\"מ", 40, True)
    p.line("ח.פ 000000059", 24)
    p.rule(False)
    p.line("קבלה מס' 2026-5517", 32, True, "center")
    p.pair("תאריך:", "03/11/2026")
    p.pair("התקבל מאת:", "")
    p.line("בית ספר לנהיגה לדוגמה, ע.מ 000000018", 26)
    p.rule()
    p.pair("פוליסת ביטוח רכב לימוד, תשלום 3 מתוך 12", "1,250.00")
    p.pair("מס' רכב:", "00-000-01")
    p.rule()
    p.pair("סה\"כ התקבל:", "1,250.00", 32, True)
    p.line("ביטוח פטור ממע\"מ", 22)
    p.space(20)
    p.line("מסמך לדוגמה בלבד - לא אמיתי", 22)
    expected = {
        "document_type": "receipt",
        "vendor_name": "ביטוח לדוגמה בע\"מ",
        "vendor_business_id": "000000059",
        "date": "2026-11-03",
        "time": None,
        "total_amount": 1250.00,
        "vat_amount": 0,
        "invoice_number": "2026-5517",
        "transaction_number": None,
        "category": "insurance",
        "vehicle_number": "00-000-01",
        "customer_business_ids": ["000000018"],
    }
    return p.crop(), expected


def parts_store_receipt():
    p = Paper(620, 1100)
    p.line("חלפים לדוגמה", 34, True, "center")
    p.line("עוסק מורשה 000000067", 22, align="center")
    p.rule()
    p.line("חשבונית מס / קבלה 88412", 26, True, "center")
    p.pair("02/12/2026", "16:05", 24)
    p.rule()
    p.pair("מגב קדמי x2", "96.00")
    p.pair("נורת H7", "45.00")
    p.pair("נוזל מגבים", "18.00")
    p.rule()
    p.pair("סה\"כ:", "159.00", 30, True)
    p.pair("כולל מע\"מ 18%:", "24.25")
    p.pair("מזומן:", "200.00")
    p.pair("עודף:", "41.00")
    p.space()
    p.line("מסמך לדוגמה בלבד", 20, align="center")
    expected = {
        "document_type": "tax_invoice_receipt",
        "vendor_name": "חלפים לדוגמה",
        "vendor_business_id": "000000067",
        "date": "2026-12-02",
        "time": "16:05",
        "total_amount": 159.00,
        "vat_amount": 24.25,
        "invoice_number": "88412",
        "transaction_number": None,
        "category": "parts",
        "vehicle_number": None,
    }
    return p.crop(), expected


def car_wash_receipt():
    p = Paper(560, 900)
    p.line("שטיפת רכב הבדיה", 32, True, "center")
    p.line("ע.מ 000000075", 22, align="center")
    p.rule()
    p.line("קבלה 3307", 26, True, "center")
    p.pair("תאריך:", "08/12/2026")
    p.pair("שעה:", "11:20")
    p.rule()
    p.pair("שטיפה חיצונית + פנימית", "60.00")
    p.rule()
    p.pair("סה\"כ:", "60.00", 30, True)
    p.pair("מע\"מ כלול:", "9.15")
    p.space()
    p.line("מסמך לדוגמה בלבד", 20, align="center")
    expected = {
        "document_type": "tax_invoice_receipt",
        "vendor_name": "שטיפת רכב הבדיה",
        "vendor_business_id": "000000075",
        "date": "2026-12-08",
        "time": "11:20",
        "total_amount": 60.00,
        "vat_amount": 9.15,
        "invoice_number": "3307",
        "transaction_number": None,
        "category": "other",
        "vehicle_number": None,
    }
    return p.crop(), expected


def crumpled_unreadable():
    img, _ = fuel_receipt("17/11/2026", "18:30", 30.0, 7.26, "00-000-01", 58999, 771999, 2)
    # smear and fold so nothing can be read
    img = img.filter(ImageFilter.GaussianBlur(9))
    d = ImageDraw.Draw(img)
    rnd = random.Random(7)
    for _ in range(14):
        y = rnd.randrange(img.height)
        d.line((0, y, img.width, y + rnd.randint(-80, 80)), fill=(150, 150, 140), width=rnd.randint(6, 18))
    return img, {"readable": False}


def screenshot_of(img):
    """A phone screenshot of a document open in a viewer app."""
    w, h = 1170, 2532
    shot = Image.new("RGB", (w, h), (242, 242, 247))
    d = ImageDraw.Draw(shot)
    d.rectangle((0, 0, w, 150), fill=(248, 248, 248))
    d.text((w - 40, 120), "חשבונית.pdf", font=font(40, True), fill=(0, 0, 0), anchor="rs", direction="rtl")
    d.text((40, 120), "9:41", font=font(40, True), fill=(0, 0, 0), anchor="ls")
    doc = img.resize((w - 80, int(img.height * (w - 80) / img.width)), Image.LANCZOS)
    shot.paste(doc, (40, 220))
    return shot


# ---------------------------------------------------------------- build

def main():
    expected = {}

    fuel, fuel_exp = fuel_receipt("14/11/2026", "07:42", 41.30, 7.26, "00-000-01", 58213, 771204, 4)
    a = jpeg_bytes(photograph(fuel, seed=1, angle=-1.5))
    (OUT / "fuel-receipt-FAKE.jpg").write_bytes(a)
    expected["fuel-receipt-FAKE.jpg"] = [fuel_exp]

    # Duplicate 1: the same fuel receipt photographed again (different angle and light).
    b = jpeg_bytes(photograph(fuel, seed=2, angle=2.0, bg=(70, 74, 80), light=1.06))
    (OUT / "fuel-receipt-again-FAKE.jpg").write_bytes(b)
    expected["fuel-receipt-again-FAKE.jpg"] = [dict(fuel_exp, duplicate_of="fuel-receipt-FAKE.jpg#1")]

    # CamScanner-style PDF: image only, no text layer, 4 pages.
    supplier, supplier_exp = supplier_invoice()
    insurance, insurance_exp = insurance_receipt()
    parts, parts_exp = parts_store_receipt()
    smudge, smudge_exp = crumpled_unreadable()
    pages = [
        supplier.convert("L").convert("RGB"),
        insurance.convert("L").convert("RGB"),
        photograph(parts, seed=3, angle=1.5, size=(1100, 1500)),
        photograph(smudge, seed=4, angle=-6, size=(1100, 1500)),
    ]
    a4 = (1240, 1754)  # A4 at 150 dpi
    framed = []
    for pg in pages:
        bg = Image.new("RGB", a4, (255, 255, 255))
        pg = pg.copy()
        pg.thumbnail((a4[0] - 80, a4[1] - 80))
        bg.paste(pg, ((a4[0] - pg.width) // 2, 40))
        framed.append(bg)
    framed[0].save(OUT / "camscanner-batch-FAKE.pdf", "PDF", resolution=150, save_all=True, append_images=framed[1:], quality=80)
    expected["camscanner-batch-FAKE.pdf"] = [supplier_exp, insurance_exp, parts_exp, smudge_exp]

    # Duplicate 2: the supplier invoice again, as a phone screenshot.
    buf = io.BytesIO()
    screenshot_of(supplier).save(buf, "PNG")
    (OUT / "supplier-invoice-screenshot-FAKE.png").write_bytes(buf.getvalue())
    expected["supplier-invoice-screenshot-FAKE.png"] = [dict(supplier_exp, duplicate_of="camscanner-batch-FAKE.pdf#1")]

    # ZIP: a second fuel receipt, a car wash receipt, and the first fuel photo again (same bytes).
    fuel2, fuel2_exp = fuel_receipt("05/12/2026", "19:15", 35.80, 7.31, "00-000-01", 60177, 772840, 1)
    wash, wash_exp = car_wash_receipt()
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("fuel-december-FAKE.jpg", jpeg_bytes(photograph(fuel2, seed=5, angle=2.2)))
        z.writestr("car-wash-FAKE.jpg", jpeg_bytes(photograph(wash, seed=6, angle=-1.0, bg=(150, 150, 150))))
        z.writestr("fuel-receipt-FAKE.jpg", a)
    (OUT / "receipts-FAKE.zip").write_bytes(zbuf.getvalue())
    # Listed in the order the app reads them (entry names sorted).
    expected["receipts-FAKE.zip"] = [
        dict(wash_exp, entry="car-wash-FAKE.jpg"),
        dict(fuel2_exp, entry="fuel-december-FAKE.jpg"),
        {"entry": "fuel-receipt-FAKE.jpg", "same_bytes_as": "fuel-receipt-FAKE.jpg#1"},
    ]

    (OUT / "expected.json").write_text(json.dumps(expected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("written:", ", ".join(sorted(expected)))


if __name__ == "__main__":
    main()
