#!/usr/bin/env python3
"""Encode product gallery images for the repository.

For every product in the source directory this writes three base64 text
assets into assets/product-images/:

  <slug>.webp.b64         from <slug>-main.png   (hero, 1200x900 WebP)
  <slug>-detail.webp.b64  from <slug>-detail.png (close-up, 1200x900 WebP)
  <slug>-size.webp.b64    derived from the main image: the photo framed
                          on the brand navy with measurement guide lines
                          and ticks. No numbers: dimensions are never
                          invented, so the guide stays unlabeled until
                          the owner confirms sizes.

WebP quality starts at 80 and steps down only if a file would exceed
150 KB, keeping product pages fast. scripts/decode-product-images.mjs
decodes the assets into public/shop/ before dev/build. Usage:

  python3 scripts/derive-product-gallery.py <source-dir> [assets-dir]
"""
import base64
import io
import sys
from pathlib import Path

from PIL import Image, ImageDraw

NAVY = (13, 27, 62)  # brand navy backdrop for the size guide
GUIDE = (148, 178, 226)
SIZE = (1200, 900)
MAX_BYTES = 150 * 1024


def fit(image: Image.Image) -> Image.Image:
    """Center-crop to 4:3 and resize to 1200x900 (sources are 4:3)."""
    width, height = image.size
    target = SIZE[0] / SIZE[1]
    if width / height > target:
        crop_w = int(height * target)
        left = (width - crop_w) // 2
        image = image.crop((left, 0, left + crop_w, height))
    elif width / height < target:
        crop_h = int(width / target)
        top = (height - crop_h) // 2
        image = image.crop((0, top, width, top + crop_h))
    return image.resize(SIZE, Image.LANCZOS)


def size_image(main: Image.Image) -> Image.Image:
    """Main photo framed on navy with measurement guide lines (no numbers)."""
    canvas = Image.new("RGB", SIZE, NAVY)
    inset_w, inset_h = 860, 645
    inset = main.resize((inset_w, inset_h), Image.LANCZOS)
    x0 = (SIZE[0] - inset_w) // 2
    y0 = (SIZE[1] - inset_h) // 2 - 24
    x1, y1 = x0 + inset_w, y0 + inset_h
    canvas.paste(inset, (x0, y0))
    draw = ImageDraw.Draw(canvas)
    draw.rectangle([x0, y0, x1, y1], outline=GUIDE, width=2)
    # Horizontal guide below with end ticks and a center tick.
    gy = y1 + 44
    draw.line([x0, gy, x1, gy], fill=GUIDE, width=2)
    for tx in (x0, (x0 + x1) // 2, x1):
        draw.line([tx, gy - 12, tx, gy + 12], fill=GUIDE, width=2)
    # Vertical guide beside the photo with end ticks and a center tick.
    gx = x1 + 44
    draw.line([gx, y0, gx, y1], fill=GUIDE, width=2)
    for ty in (y0, (y0 + y1) // 2, y1):
        draw.line([gx - 12, ty, gx + 12, ty], fill=GUIDE, width=2)
    # Extension lines from the photo edges to the guides.
    for ex in (x0, x1):
        draw.line([ex, y1 + 8, ex, gy + 16], fill=GUIDE, width=1)
    for ey in (y0, y1):
        draw.line([x1 + 8, ey, gx + 16, ey], fill=GUIDE, width=1)
    return canvas


def encode(image: Image.Image, target: Path) -> int:
    for quality in (80, 75, 70, 65, 60):
        buffer = io.BytesIO()
        image.save(buffer, "WEBP", quality=quality, method=6)
        if buffer.tell() <= MAX_BYTES or quality == 60:
            break
    target.write_text(base64.b64encode(buffer.getvalue()).decode("ascii"))
    return buffer.tell()


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    source = Path(sys.argv[1]).expanduser()
    assets = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("assets/product-images")
    assets.mkdir(parents=True, exist_ok=True)
    mains = sorted(source.glob("*-main.png"))
    if not mains:
        print(f"no *-main.png images in {source}")
        return 1
    total = 0
    largest = (0, "")
    for path in mains:
        slug = path.name[: -len("-main.png")]
        detail_path = source / f"{slug}-detail.png"
        if not detail_path.exists():
            print(f"missing detail image for {slug}")
            return 1
        main_image = fit(Image.open(path).convert("RGB"))
        detail_image = fit(Image.open(detail_path).convert("RGB"))
        for image, name in (
            (main_image, f"{slug}.webp.b64"),
            (detail_image, f"{slug}-detail.webp.b64"),
            (size_image(main_image), f"{slug}-size.webp.b64"),
        ):
            size = encode(image, assets / name)
            total += size
            if size > largest[0]:
                largest = (size, name)
        print(slug)
    print(
        f"{len(mains)} products, {len(mains) * 3} assets, "
        f"{total / 1e6:.2f} MB WebP total, "
        f"largest {largest[1]} {largest[0] // 1024} KB"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
