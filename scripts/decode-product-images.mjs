// Product cover images are stored as base64 text so they can travel through
// text-only repository tooling; the real .webp files are generated into
// public/shop before dev/build. Edit the .b64 source, not the generated file.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const sourceDir = path.join(process.cwd(), "assets", "product-images");
const targetDir = path.join(process.cwd(), "public", "shop");
await mkdir(targetDir, { recursive: true });
for (const name of await readdir(sourceDir)) {
  if (!name.endsWith(".webp.b64")) continue;
  const encoded = await readFile(path.join(sourceDir, name), "utf8");
  const target = path.join(targetDir, name.slice(0, -".b64".length));
  await writeFile(target, Buffer.from(encoded.replace(/\s/g, ""), "base64"));
}
