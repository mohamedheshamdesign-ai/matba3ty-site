// Renders every Matba3ty motion asset in one bundle pass.
// Usage: node render-all.mjs [CompId ...]   (no args = all)
import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

const JOBS = [
  // A — product loops (crf high: small files for product pages)
  ['CardsLoop', 'out/business-cards-loop.mp4', 29],
  ['FlyersLoop', 'out/flyers-loop.mp4', 29],
  ['StickersLoop', 'out/stickers-loop.mp4', 29],
  ['RollUpLoop', 'out/roll-up-loop.mp4', 29],
  ['BagsLoop', 'out/bags-loop.mp4', 29],
  ['MugsLoop', 'out/mugs-loop.mp4', 29],
  // B — ad examples (social: quality first, still <3MB)
  ['CardsAdReel', 'out/cards-ad-reel.mp4', 23],
  ['CardsAdSquare', 'out/cards-ad-square.mp4', 23],
  ['CardsAdWide', 'out/cards-ad-wide.mp4', 23],
  ['FlyersAdReel', 'out/flyers-ad-reel.mp4', 23],
  ['FlyersAdSquare', 'out/flyers-ad-square.mp4', 23],
  ['FlyersAdWide', 'out/flyers-ad-wide.mp4', 23],
  // C — explainers
  ['ExplainerHowToOrder', 'out/explainer-how-to-order.mp4', 26],
  ['ExplainerPrepareFile', 'out/explainer-prepare-file.mp4', 26],
  ['ExplainerFinishing', 'out/explainer-finishing.mp4', 26],
];

const only = process.argv.slice(2);
const jobs = only.length ? JOBS.filter(([id]) => only.includes(id)) : JOBS;

console.log('Bundling…');
const serveUrl = await bundle({
  entryPoint: path.join(root, 'src/index.tsx'),
  publicDir: path.join(root, 'public'),
});
console.log('Bundled:', serveUrl);

for (const [id, out, crf] of jobs) {
  const t0 = Date.now();
  const composition = await selectComposition({serveUrl, id});
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    crf,
    muted: true,
    concurrency: 2,
    imageFormat: 'jpeg',
    jpegQuality: 88,
    outputLocation: path.join(root, out),
    onProgress: ({progress}) => {
      if (Math.round(progress * 100) % 25 === 0) process.stdout.write(`\r${id} ${Math.round(progress * 100)}%   `);
    },
  });
  console.log(`\nDONE ${id} -> ${out} in ${Math.round((Date.now() - t0) / 1000)}s`);
}
console.log('ALL DONE');
