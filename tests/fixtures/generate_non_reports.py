"""Invented files that are NOT income reports, to test rejection.

Run from the repository root: python3 tests/fixtures/generate_non_reports.py
"""
import os
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import black, Color

pdfmetrics.registerFont(TTFont("DV", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
OUT = os.path.join(os.path.dirname(__file__))

def vis(s):
    import re
    heb = lambda t: bool(re.search(r"[\u0590-\u05ff]", t))
    return " ".join(t[::-1] if heb(t) else t for t in s.split(" ")[::-1])

# 1. A fuel receipt: a real PDF with Hebrew text, but not an income report.
c = canvas.Canvas(os.path.join(OUT, "not-a-report-fuel-receipt-FAKE.pdf"), pagesize=(300, 420))
c.setFont("DV", 12)
for i, line in enumerate(["תחנת דלק לדוגמה", "חשבונית מס קבלה 12345", "תאריך 13/12/2026", "סולר 40.00 ליטר", 'סה"כ 280.00', 'מע"מ 18%']):
    t = vis(line)
    c.drawString(280 - pdfmetrics.stringWidth(t, "DV", 12), 380 - i * 24, t)
c.showPage(); c.save()

# 2. A "scan": a page with only drawn shapes and no text layer.
c = canvas.Canvas(os.path.join(OUT, "not-a-report-scan-no-text-FAKE.pdf"), pagesize=(595, 842))
c.setFillColor(Color(.9, .9, .9)); c.rect(40, 40, 515, 762, fill=1, stroke=0)
c.setFillColor(black)
for i in range(30):
    c.rect(60, 760 - i * 24, 300 + (i * 37) % 170, 8, fill=1, stroke=0)
c.showPage(); c.save()

# 3. Not a PDF at all.
with open(os.path.join(OUT, "not-a-pdf.txt"), "w", encoding="utf-8") as f:
    f.write("זה קובץ טקסט, לא דוח.\n")
print("ok")
