# Matba3ty design

Identity (owner decision, 28 December 2026): the official Matba3ty mark,
unmodified; navy #172039 and white lead and are the only button colours.
Helper colours from the logo (sky, violet, pink, mint) support them in small
icons, dots, status marks and pale backgrounds. A flat lemon (#ffe45c) may
mark one key word or a price on navy. No gold in the interface or imagery. The primary action is navy on white
and white on navy. Slate #46546E for supporting text,
WhatsApp green #0E7A3E for WhatsApp only. IBM Plex Sans Arabic.
RTL first; codes/dimensions use tabular figures and explicit direction.
Spacing 4/8/12/16/24/32/48. Radius 8/12/16/24. AA contrast, 3px visible
focus, reduced motion respected. Print shows only the selected invoice
or job ticket.

## Storefront
Body 16-17px/1.75, page titles clamp 28-36, hero 40-60, nothing under 14px
except picture captions in the category row (13.5px bold). Touch targets
>=48px. Calm MOO density: generous whitespace, one navy primary action
per view, product cards image/title/price/turnaround only, equal heights.
Motion: loops 3-5s, lazy, poster-first, muted, play only when visible,
reduced-motion safe. No heavy autoplay hero.

## Dashboard (rebuilt 2026-12-28, styles beside src/app/v2.css)
Shared tokens live in `src/app/v2.css`; the storefront and dashboard each
have their own stylesheet next to it. Calm first: base 15px/1.65, page
titles 22-26, nothing wider than the screen. White side list with seven
places; the sections of a place are tabs on its page. Lists are tables with
search and status pills, a number edits in its cell, everything else opens on
its own page, popups only ask for confirmation. Long lists are searched and
picked, never shown as switches. Row menu 40px, 46px on phones; inputs and
buttons 44px or more. Status is always words plus colour. One navy action per
screen. A sticky bar appears only while something is unsaved.

## Pictures and motion
Every launch product has three studio pictures (whole, close, other angle)
and where it helps a four second loop. Real thickness, soft window light,
fictional Egyptian designs. Guide: `docs/design/blender-studio.md`.

## Copy
Plain Egyptian Arabic, customer language not print-trade language.
Say a thing once, in the one place it belongs. Price wording honest:
approved bases plain, everything else preliminary and confirmed on
WhatsApp, shipping confirmed by governorate/address on WhatsApp.
