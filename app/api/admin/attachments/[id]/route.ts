import { getCurrentUser } from "@/lib/auth";
import { attachmentResponse, getAttachment } from "@/lib/attachments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 403 });
  const attachment = getAttachment((await params).id);
  if (!attachment) return Response.json({ ok: false }, { status: 404 });
  return attachmentResponse(attachment);
}
