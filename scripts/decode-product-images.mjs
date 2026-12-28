// Product cover images are stored as base64 text so they can travel through
// text-only repository tooling; the real .webp files are generated into
// public/shop before dev/build. Edit the .b64 source, not the generated file.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

async function decodeDir(sourceDir, targetDir, suffixes) {
  await mkdir(targetDir, { recursive: true });
  let names = [];
  try { names = await readdir(sourceDir); } catch { return; }
  for (const name of names) {
    if (!suffixes.some((suffix) => name.endsWith(suffix))) continue;
    const encoded = await readFile(path.join(sourceDir, name), "utf8");
    const target = path.join(targetDir, name.slice(0, -".b64".length));
    await writeFile(target, Buffer.from(encoded.replace(/\s/g, ""), "base64"));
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
