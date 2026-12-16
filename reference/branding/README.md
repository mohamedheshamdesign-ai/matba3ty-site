# Print Calc Pro — Brand Mark

Draft for the owner's approval. Hand-built vector SVG (no AI-generated imagery);
edit `logo.svg` / `mark.svg` directly in any vector editor.

## Concept

1. One idea: a **sheet of paper** (print) whose lower half is a **calculator key grid** (calculation) — the two halves of the product in a single mark.
2. The six keys carry the **four CMYK process colours** (the owner's revision, 2026-12-01): top row Cyan → Magenta → Yellow, bottom-left Black, bottom-middle white (navy on the reversed mark), bottom-right the royal-blue "equals" key — the answer. The folded top-right corner stays royal blue.
3. Flat, geometric, generous spacing: the mark holds its silhouette down to 16 px and works in a single colour (navy on white, or white on navy) — the CMYK version is the full-colour mark; the single-colour fallback drops the key colours to white/navy.

## Colours

| Name | Hex | Use |
| --- | --- | --- |
| Navy | `#0B1F3A` | Sheet, "Print Calc" wordmark |
| Royal Blue | `#2563EB` | Folded corner, equals key, "Pro" |
| Reversed accent | `#3B82F6` | "Pro" on navy backgrounds only (lightened for contrast) |
| White | `#FFFFFF` | Print lines, one key, reversed sheet |
| Cyan (C) | `#00AEEF` | Top-left key |
| Magenta (M) | `#EC008C` | Top-middle key |
| Yellow (Y) | `#FFF200` | Top-right key |
| Black (K) | `#111111` | Bottom-left key |

Palette: the product's "Print Ink" system + the four CMYK process colours in the key grid only.

## Key-colour decisions (documented)

- The **equals key stays royal blue** `#2563EB`, not a CMYK colour: it is the brand accent and "the answer", matching the folded corner. A CMYK key there would break the mark's link to the brand blue.
- **Black key on the navy sheet** would disappear, so it carries a **2.5-unit white ring** (`stroke="#FFFFFF"`) in the standard mark.
- **Yellow key on the white sheet** (reversed mark) would disappear, so it carries a **2.5-unit navy ring** (`stroke="#0B1F3A"`) in the reversed mark.
- At 16 px the K key blends into the navy sheet and the grid reads through the bright C/M/Y keys plus the white key — the sheet silhouette (119 opaque px, same as before) is unaffected.

## Files

| File | Use |
| --- | --- |
| `logo.svg` | Full lockup (mark + "Print Calc Pro") — the vector source. Wordmark: IBM Plex Sans SemiBold (falls back to system sans if Plex is not installed). |
| `logo-white.svg` | Reversed lockup for navy/dark backgrounds. |
| `logo.png` / `logo-white.png` | Lockup exports, 1200 px wide, transparent. |
| `mark.svg` | Icon mark alone — the vector source for icons. |
| `mark-white.svg` | Reversed mark for navy/dark backgrounds. |
| `mark-1024.png`, `mark-512.png`, `mark-256.png`, `mark-128.png`, `mark-48.png`, `mark-32.png`, `mark-16.png` | Mark exports, transparent background. Use the size closest to the display size; never upscale a small one. |
| `PrintCalcPro.ico` | Windows icon: 256 / 128 / 48 / 32 / 16 px in one file. Use for the installer and the desktop shortcut. |
| `favicon.ico` | App favicon: 32 / 16 px. |
| `preview.png` | One-glance sheet: lockup on white, lockup on navy, icon at 48/32/16 px, colours. |

## Rules

- Clear space around the mark: at least the height of one key grid square on all sides.
- Minimum sizes: mark 16 px, lockup 120 px wide. Below that, use the mark alone.
- Do not stretch, recolour, add shadows, or put the navy mark on a dark background — use `mark-white.svg` there.
- The wordmark is always "Print Calc" navy + " Pro" royal blue (or white + `#3B82F6` reversed). Never set the whole wordmark in one colour.
