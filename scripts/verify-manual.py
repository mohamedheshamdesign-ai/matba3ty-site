"""Render every manual page locally and inspect document structure without uploading it."""
from pathlib import Path
import json
import re
import zipfile
import xml.etree.ElementTree as ET
import pypdfium2 as pdfium
from pypdf import PdfReader
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent
folder = root / "docs" / "manuals"
stem = "Matba3ty-Complete-User-Manual-AR"
output = root / ".data" / "manual-review"
output.mkdir(parents=True, exist_ok=True)
report = json.loads((folder / "generation-report.json").read_text(encoding="utf-8"))
reader = PdfReader(folder / f"{stem}.pdf")
assert len(reader.pages) == report["expectedPdfPages"], "Unexpected PDF page count"
pdf = pdfium.PdfDocument(str(folder / f"{stem}.pdf"))
thumbnails = []
for number in range(len(pdf)):
    bitmap = pdf[number].render(scale=1.6)
    image = bitmap.to_pil().convert("RGB")
    image.save(output / f"page-{number+1:02d}.png")
    thumb = image.copy()
    thumb.thumbnail((476, 674))
    thumbnails.append(thumb)
for first in range(0, len(thumbnails), 4):
    sheet = Image.new("RGB", (1000, 1430), "#e7ebf2")
    draw = ImageDraw.Draw(sheet)
    for slot, thumb in enumerate(thumbnails[first:first+4]):
        x = 12 + (slot % 2) * 500
        y = 24 + (slot // 2) * 710
        sheet.paste(thumb, (x, y))
        draw.text((x, y-16), f"PAGE {first+slot+1}", fill="#172039")
    sheet.save(output / f"sheet-{first//4+1:02d}.png")
with zipfile.ZipFile(folder / f"{stem}.docx") as archive:
    assert archive.testzip() is None, "Invalid DOCX archive"
    document = ET.fromstring(archive.read("word/document.xml"))
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    rtl = len(document.findall(".//w:bidi", ns))
    headings = len(document.findall(".//w:pStyle", ns))
    assert rtl >= 36 and headings >= 36, "Missing RTL or editable headings"
    assert len([name for name in archive.namelist() if name.startswith("word/media/")]) >= 17
pdf_bytes = (folder / f"{stem}.pdf").read_bytes()
assert b"/FontFile2" in pdf_bytes, "No embedded font program found"
assert b"/Outlines" in pdf_bytes, "Missing PDF navigation outline"
result = {"pages": len(reader.pages), "renderedPages": len(thumbnails), "contactSheets": (len(thumbnails)+3)//4,
          "embeddedFontProgram": True, "pdfOutline": True, "docxRtlParagraphs": rtl,
          "docxStyledParagraphs": headings, "visualReview": "pending; rendering is not visual approval"}
(output / "verification.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
print(json.dumps(result))
