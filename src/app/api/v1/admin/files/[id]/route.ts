import { handle } from "@/lib/http";
import { allowed } from "@/lib/admin";
import { currentStaff, HttpError, staff } from "@/lib/security";
import { readState } from "@/lib/storage";
import { download } from "@/lib/uploads";
export async function GET(
  _: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const person = await staff();
    const { id } = await context.params;
    const state = await readState();
    const file = state.uploads.find(
      (item) => item.id === id && (item.orderId || item.quotationId),
    );
    if (
      !file ||
      !allowed(person, file.purpose === "receipt" ? "finance" : "orders")
    )
      throw new HttpError(404, "الملف مش متاح.");
    currentStaff(state.staff,person,file.purpose === 'receipt' ? 'finance' : 'orders',state.authChanges);
    const result = await download(file);
    if ("url" in result && result.url)
      return new Response(null, { status: 302, headers: { Location: result.url, "Cache-Control": "no-store" } });
    return new Response(new Uint8Array(result.bytes!), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
