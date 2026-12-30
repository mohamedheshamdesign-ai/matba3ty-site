import { handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit, staff } from "@/lib/security";
import { readState } from "@/lib/storage";
import { moveStoreMedia } from "@/lib/store-media";

/** The owner moves older uploads out of the shop's data, a few at a time. */
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const actor = await staff("settings");
    if (actor.role !== "owner") throw new HttpError(403, "الخطوة دي لصاحب المطبعة بس.");
    await rateLimit("store-media-move", 60, 60, actor.id);
    return json(await moveStoreMedia(actor, await readState()));
  });
}
