import { handle } from "@/lib/http";
import { HttpError, staff } from "@/lib/security";
import { readState } from "@/lib/storage";
import { publishedMedia, readStoreMedia } from "@/lib/store-media";

export async function GET(
  _: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const { id } = await context.params;
    const missing = new HttpError(404, "الصورة مش متاحة.");
    if (!/^media-[a-f0-9]{64}$/.test(id)) throw missing;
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
    return new Response(new Uint8Array(Buffer.from(item.data, "base64")), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  });
}
