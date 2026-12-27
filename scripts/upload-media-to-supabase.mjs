// Upload decoded product media to Supabase Storage (Phase 2).
// Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/upload-media-to-supabase.mjs [--dry-run]
// After upload, set NEXT_PUBLIC_MEDIA_BASE_URL to the bucket public base
// (e.g. https://<ref>.supabase.co/storage/v1/object/public/shop-media)
// so /shop/... paths resolve to the CDN. Keys come from env only.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
const dry = process.argv.includes("--dry-run");
const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = process.env.SUPABASE_MEDIA_BUCKET || "shop-media";
if (!dry && (!base || !key)) { console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }
async function walk(dir, prefix) {
  let count = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name), rel = `${prefix}/${e.name}`;
    if (e.isDirectory()) { count += await walk(full, rel); continue; }
    if (dry) { console.log("would upload", rel); count++; continue; }
    const body = await readFile(full);
    const res = await fetch(`${base}/storage/v1/object/${bucket}/${rel}`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "x-upsert": "true",
        "cache-control": "public, max-age=31536000, immutable",
        "content-type": e.name.endsWith(".mp4") ? "video/mp4" : "image/webp" },
      body,
    });
    if (!res.ok) throw new Error(`${rel}: ${res.status} ${await res.text()}`);
    count++;
  }
  return count;
}
console.log("files:", await walk("public/shop", "shop"));
