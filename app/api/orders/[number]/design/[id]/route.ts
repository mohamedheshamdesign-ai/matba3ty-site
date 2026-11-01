import { getCurrentUser } from "@/lib/auth";
import { attachmentResponse, getAttachment } from "@/lib/attachments";
import { hasOrderAccess } from "@/lib/order-access";
import { getOrderByNumber } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ number: string; id: string }> },
) {
  const { number, id } = await params;
  const order = getOrderByNumber(number.toUpperCase());
  if (!order) return Response.json({ ok: false }, { status: 404 });
  const attachment = getAttachment(id);
  if (!attachment || attachment.order_id !== order.id) {
    return Response.json({ ok: false }, { status: 404 });
  }
  const user = await getCurrentUser();
  const allowed =
    Boolean(user) || (await hasOrderAccess(order.id, order.access_token_hash));
  if (!allowed) return Response.json({ ok: false }, { status: 403 });
  return attachmentResponse(attachment);
}
