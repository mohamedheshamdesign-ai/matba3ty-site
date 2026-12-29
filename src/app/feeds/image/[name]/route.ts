import { imagePath } from "@/lib/product-image";
import { productFeed } from "@/lib/product-feeds";
import { site } from "@/lib/discoverability";
import { readState } from "@/lib/storage";

export const dynamic = "force-dynamic";
/** Meta and TikTok read JPEG and PNG only, and the shop's pictures are WebP.
 * Only a picture that is in the list now is converted. */
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  // One picture has one address, so nobody can ask for it a million ways.
  const { pathname, search } = new URL(request.url);
  if (search) return new Response(null, { status: 308, headers: { Location: pathname } });
  const id = (await params).name.replace(/\.jpg$/, "");
  const missing = () => new Response(null, { status: 404 });
  if (!productFeed((await readState()).config).items.some((item) => item.imageId === id)) return missing();
  const picture = await fetch(new URL(imagePath(id), site), { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!picture?.ok) return missing();
  const { default: sharp } = await import("sharp");
  const jpeg = await sharp(Buffer.from(await picture.arrayBuffer()), { limitInputPixels: 24_000_000 })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 88 }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, s-maxage=2592000", "X-Robots-Tag": "noindex" } });
}
