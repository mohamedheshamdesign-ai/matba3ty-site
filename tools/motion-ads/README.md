# Matba3ty Motion Assets (Remotion)

Illustrative motion graphics for Matba3ty (مطبعتي) — abstract sample designs in
brand colours. These are **not** executed print work, and the artwork carries no
client names, logos, testimonials or prices.

Brand: navy `#172039`, magenta `#ae007d`, gold `#ffcd38` (signature, never text
on light), paper `#fafbfe`, WhatsApp green `#0e7a3e` (WhatsApp CTA only).
Font: IBM Plex Sans Arabic (woff2 in `public/fonts/`, loaded via FontFace +
`delayRender` in `src/shared.tsx` so Arabic shaping is correct before frame 1).

## Layout

- `src/shared.tsx` — brand tokens, font loader, background, wordmark, abstract `SampleArt`, sheen
- `src/loops.tsx` — 6 product-page loops (960×720, 5s, 24fps)
- `src/ads.tsx` — data-driven ad template `AdTemplate` (props below)
- `src/explainers.tsx` — 3 explainer videos (1280×720)
- `src/index.tsx` — all compositions registered
- `render-all.mjs` — renders everything in one bundle pass
- `out/` — finished MP4s + WebP posters (see `MANIFEST.md`)
- `node_modules` — symlink to `~/workspace/video-motion-studio/studio/node_modules`
  (Remotion 4.0.551). If the symlink breaks: `npm i remotion@4.0.551 @remotion/cli@4.0.551 @remotion/bundler@4.0.551 @remotion/renderer@4.0.551 react react-dom`

## Render everything

```bash
cd ~/workspace/matba3ty-motion-assets/remotion
node render-all.mjs            # all 15 videos
node render-all.mjs CardsLoop  # or named compositions only
```

## Ad template — add a new product

The template takes props `{productName, priceLine, turnaroundLine, ctaLine}` and
renders 9:16, 1:1 and 16:9 from the same component. Only use prices Mohamed has
approved; if a turnaround isn't approved, put the positioning line
«أسرع طباعة بدون تعقيد» in `turnaroundLine` instead of inventing one.

```bash
cd ~/workspace/matba3ty-motion-assets/remotion
PROPS='{"productName":"كروت شخصية","priceLine":"من 200 جنيه · 100 كارت","turnaroundLine":"تنفيذ 24–48 ساعة","ctaLine":"اطلب على واتساب"}'
./node_modules/.bin/remotion render src/index.tsx AdReel   out/cards-ad-reel.mp4   --props="$PROPS" --public-dir=public --codec=h264 --crf=23 --muted
./node_modules/.bin/remotion render src/index.tsx AdSquare out/cards-ad-square.mp4 --props="$PROPS" --public-dir=public --codec=h264 --crf=23 --muted
./node_modules/.bin/remotion render src/index.tsx AdWide   out/cards-ad-wide.mp4   --props="$PROPS" --public-dir=public --codec=h264 --crf=23 --muted
```

To make the new product permanent, add three `<Composition>` lines in
`src/index.tsx` next to `CardsAdReel` etc. with its props as `defaultProps`,
and a row in `render-all.mjs`.

## Posters (WebP)

```bash
ffmpeg -ss 2 -i out/business-cards-loop.mp4 -frames:v 1 -vf scale=720:-2 -quality 80 out/business-cards-loop-poster.webp
```

## Notes

- All videos are H.264, muted, no audio track, 24fps.
- Loops are built to loop seamlessly (motion returns to its start state).
- Remotion license: free incl. commercial for Mohamed as an individual
  (company license needed only above 3 employees).
