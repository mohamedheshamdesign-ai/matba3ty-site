# Matba3ty design

Identity (Mohamed's, unmodified): bilingual Matba3ty mark, Ink navy
#172039, Magenta #AE007D primary action, Gold #FFCD38 signature touch
(never text on light), Paper #FAFBFE background, Slate #46546E supporting
text, WhatsApp green #0E7A3E for WhatsApp only. IBM Plex Sans Arabic.
RTL first; codes/dimensions use tabular figures and explicit direction.
Spacing 4/8/12/16/24/32/48. Radius 8/12/16/24. AA contrast, 3px visible
focus, reduced motion respected. Print shows only the selected invoice
or job ticket.

## Storefront
Body 16-17px/1.75, page titles clamp 28-36, hero 40-60. Touch targets
>=48px. Calm MOO density: generous whitespace, one magenta primary action
per view, product cards image/title/price/turnaround only, equal heights.
Motion: loops 3-5s, lazy, poster-first, muted, play only when visible,
reduced-motion safe. No heavy autoplay hero.

## Dashboard (rebuilt 2026-12-24, styles in src/app/admin.css)
Operate mode: scanability and calm over decoration. Type floors Mohamed
set: base 17.5px/1.75, tables 18px, small text >=15px, h1 32-38, h2 26,
h3 20. Buttons >=54px, inputs/selects >=56px, nav rows >=54px, checkboxes
24px with 48px label rows. Content column max 1240px, section gap 28px,
cards white on paper with 1px line and soft shadow, status as text+colour
chips (never colour alone). Sidebar navy, active item magenta, quiet
Arabic group labels. Popups: wide panel on desktop (max 1120px),
full-screen sheet on mobile, sticky action bar, visible 48px X.
Scroll areas comfortable: line-height 1.85, padded rows. One primary
(magenta) action per screen; secondary quiet outline; destructive
text-danger with confirmation.

## Copy
Plain Egyptian Arabic, customer language not print-trade language.
Say a thing once, in the one place it belongs. Price wording honest:
approved bases plain, everything else preliminary and confirmed on
WhatsApp, shipping confirmed by governorate/address on WhatsApp.
