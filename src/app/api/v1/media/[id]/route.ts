import { handle } from "@/lib/http";
import { HttpError, staff } from "@/lib/security";
import { readState } from "@/lib/storage";
import { publishedMedia, readStoreMedia } from "@/lib/store-media";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const { id: rawId } = await context.params;
    const missing = new HttpError(404, "الصورة مش متاحة.");
    // Served under its descriptive SEO filename (<name>.webp); the legacy
    // media-<hash> id keeps working for older stored configs.
    const id = rawId.replace(/\.(webp|mp4|webm)$/, "");
    if (!/^(media-[a-f0-9]{64}|[a-z0-9-]{1,70})$/.test(id)) throw missing;
    const state = await readState();
    const item = readStoreMedia(state, id);
    if (!item) throw missing;
    if (!publishedMedia(state, item)) {
      try {
        await staff(item.scope);
      } catch (error) {
        if (error instanceof HttpError && [401, 403].includes(error.status))
          throw missing;
        throw error;
      }
    }
    let bytes = Buffer.from(item.data, "base64");
    if (item.kind === "video") {
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": item.mime === "video/webm" ? "video/webm" : "video/mp4",
          "Cache-Control": publishedMedia(state, item)
            ? "public, max-age=86400, stale-while-revalidate=604800"
            : "no-store",
          "X-Content-Type-Options": "nosniff",
          "Cross-Origin-Resource-Policy": "same-origin",
        },
      });
    }
    // Responsive variant on demand (?w=400|800|1200), derived from the
    // stored original so uploads need no manual resizing step.
    const width = Number(new URL(request.url).searchParams.get("w"));
    if ([400, 800, 1200].includes(width) && (item.width ?? 0) > width) {
      const { default: sharp } = await import("sharp");
      bytes = await sharp(bytes)
        .resize(width, width, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer();
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": publishedMedia(state, item)
          ? "public, max-age=86400, stale-while-revalidate=604800"
          : "no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  });
}
