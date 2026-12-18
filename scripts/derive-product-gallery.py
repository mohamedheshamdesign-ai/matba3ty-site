#!/usr/bin/env python3
"""Derive product gallery images and encode them for the repository.

For every minimal main image (<base>.webp, 1200x900) in the source
directory this writes three base64 text assets into assets/product-images/:

  <base>.webp.b64         the main image itself
  <base>-detail.webp.b64  a clean center-crop zoom (detail close-up)
  <base>-size.webp.b64    the product inset on navy with subtle
                          measurement guide lines and ticks. No numbers:
                          dimensions are never invented, so the guide
                          stays unlabeled until the owner confirms sizes.

scripts/decode-product-images.mjs decodes the assets into public/shop/
before dev/build. Usage:

  python3 scripts/derive-product-gallery.py <source-dir> [assets-dir]
"""
import base64
import io
import sys
from pathlib import Path

from PIL import Image, ImageDraw

NAVY = (13, 27, 62)  # matches the minimal product photography backdrop
GUIDE = (148, 178, 226)
SIZE = (1200, 900)


def detail_image(main: Image.Image) -> Image.Image:
    """Center-crop zoom: crop the middle 55% and scale back to full size."""
    width, height = main.size
    crop_w, crop_h = int(width * 0.55), int(height * 0.55)
    left, top = (width - crop_w) // 2, (height - crop_h) // 2
    return main.crop((left, top, left + crop_w, top + crop_h)).resize(
        SIZE, Image.LANCZOS
    )


def size_image(main: Image.Image) -> Image.Image:
    """Product inset on navy with measurement guide lines (no numbers)."""
    canvas = Image.new("RGB", SIZE, main.getpixel((4, 4)))
    inset_w, inset_h = 860, 645
    inset = main.resize((inset_w, inset_h), Image.LANCZOS)
    x0, y0 = (SIZE[0] - inset_w) // 2, (SIZE[1] - inset_h) // 2 - 20
    canvas.paste(inset, (x0, y0))
    draw = ImageDraw.Draw(canvas)
    # Frame the product itself: find the bounding box of pixels that are
    # clearly brighter than the navy backdrop.
    gray = inset.convert("L").point(lambda value: 255 if value > 105 else 0)
    bbox = gray.getbbox()
    if bbox:
        pad = 14
        x0, y0 = x0 + max(bbox[0] - pad, 0), y0 + max(bbox[1] - pad, 0)
        x1, y1 = (SIZE[0] - inset_w) // 2 + min(bbox[2] + pad, inset_w), \
            (SIZE[1] - inset_h) // 2 - 20 + min(bbox[3] + pad, inset_h)
    else:
        x1, y1 = x0 + inset_w, y0 + inset_h
    draw.rectangle([x0, y0, x1, y1], outline=GUIDE, width=2)
    # Horizontal guide below with end ticks and a center tick.
    gy = y1 + 44
    draw.line([x0, gy, x1, gy], fill=GUIDE, width=2)
    for tx in (x0, (x0 + x1) // 2, x1):
        draw.line([tx, gy - 12, tx, gy + 12], fill=GUIDE, width=2)
    # Vertical guide beside the product with end ticks and a center tick.
    gx = x1 + 44
    draw.line([gx, y0, gx, y1], fill=GUIDE, width=2)
    for ty in (y0, (y0 + y1) // 2, y1):
        draw.line([gx - 12, ty, gx + 12, ty], fill=GUIDE, width=2)
    # Extension lines from the product edges to the guides.
    for ex in (x0, x1):
        draw.line([ex, y1 + 8, ex, gy + 16], fill=GUIDE, width=1)
    for ey in (y0, y1):
        draw.line([x1 + 8, ey, gx + 16, ey], fill=GUIDE, width=1)
    return canvas


def encode(image: Image.Image, target: Path) -> None:
    buffer = io.BytesIO()
    image.save(buffer, "WEBP", quality=82, method=6)
    target.write_text(base64.b64encode(buffer.getvalue()).decode("ascii"))


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    source = Path(sys.argv[1]).expanduser()
    assets = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("assets/product-images")
    assets.mkdir(parents=True, exist_ok=True)
    mains = sorted(
        path for path in source.glob("*.webp")
        if not path.name.endswith(("-detail.webp", "-size.webp"))
    )
    if not mains:
        print(f"no main images in {source}")
        return 1
    for path in mains:
        base = path.stem
        image = Image.open(path).convert("RGB")
        if image.size != SIZE:
            image = image.resize(SIZE, Image.LANCZOS)
        encode(image, assets / f"{base}.webp.b64")
        encode(detail_image(image), assets / f"{base}-detail.webp.b64")
        encode(size_image(image), assets / f"{base}-size.webp.b64")
        print(base)
    print(f"{len(mains)} products, {len(mains) * 3} assets")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
