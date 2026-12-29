// Product cover images are stored as base64 text so they can travel through
// text-only repository tooling; the real .webp files are generated into
// public/shop before dev/build. Edit the .b64 source, not the generated file.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd(), shop = path.join(root, "public", "shop");

async function decodeDir(sourceDir, targetDir, suffixes) {
  await mkdir(targetDir, { recursive: true });
  let names = [];
  try { names = await readdir(sourceDir); } catch { return; }
  for (const name of names) {
    if (!suffixes.some((suffix) => name.endsWith(suffix))) continue;
    const encoded = await readFile(path.join(sourceDir, name), "utf8");
    const target = path.join(targetDir, name.slice(0, -".b64".length));
    const bytes = Buffer.from(encoded.replace(/\s/g, ""), "base64");
    // The same picture keeps its date, so its small copies are not made again.
    if (!bytes.equals(await readFile(target).catch(() => Buffer.alloc(0)))) await writeFile(target, bytes);
  }
}
await decodeDir(
  path.join(process.cwd(), "assets", "product-images"),
  path.join(process.cwd(), "public", "shop"),
  [".webp.b64"],
);
// Product motion loops/posters + explainers (2026-12-23 studio round).
await decodeDir(
  path.join(process.cwd(), "assets", "product-videos"),
  path.join(process.cwd(), "public", "shop", "motion"),
  [".mp4.b64", ".webp.b64"],
);
// Photo-like pictures of the customer choices (scripts/blender/choice_images.py).
await decodeDir(
  path.join(process.cwd(), "assets", "choice-images"),
  path.join(process.cwd(), "public", "shop", "choices"),
  [".webp.b64"],
);

// A phone's card is about 180 points wide, so it gets a small copy instead of
// the 1200 pixel original (src/lib/product-image.ts, imageSources). Made here
// because the paid image service of the host stays off.
const newerThan = async (file, source) => {
  try { return (await stat(file)).mtimeMs >= (await stat(source)).mtimeMs; } catch { return false; }
};
const QUALITY = 78;
async function smallCopies(folder, width) {
  const names = (await readdir(folder)).filter((name) => name.endsWith(".webp"));
  const small = path.join(folder, `w${width}`);
  await mkdir(small, { recursive: true });
  for (let at = 0; at < names.length; at += 12) await Promise.all(names.slice(at, at + 12).map(async (name) => {
    const source = path.join(folder, name), target = path.join(small, name);
    if (await newerThan(target, source)) return;
    // Written under another name first: a stopped run never leaves half a picture.
    try {
      await sharp(source).resize({ width, withoutEnlargement: true }).webp({ quality: QUALITY }).toFile(`${target}.part`);
      await rename(`${target}.part`, target);
    } catch (cause) {
      throw new Error(`This picture cannot be read: ${path.relative(root, source)}`, { cause });
    }
  }));
}
const widths = [320, 640];
for (const width of widths) await smallCopies(shop, width);
// The still of a clip is also a thumbnail in the product gallery.
await smallCopies(path.join(shop, "motion"), 320);

// One number for all the pictures and clips. It joins their address, so a
// browser may keep them for a year and still see a new one at once. It also
// changes with the way the small copies are made.
const version = createHash("sha256").update(`${widths} q${QUALITY}`);
for (const folder of [shop, path.join(shop, "motion"), path.join(shop, "choices")])
  for (const name of (await readdir(folder)).filter((item) => /\.(webp|mp4)$/.test(item)).sort())
    version.update(name).update(await readFile(path.join(folder, name)));
await writeFile(path.join(shop, "version.txt"), version.digest("hex").slice(0, 10));
