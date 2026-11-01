import fs from "node:fs/promises";
import { get } from "@/lib/db";
import { uploadPath } from "@/lib/uploads";

export type AttachmentRow = {
  id: string;
  order_id: string | null;
  quote_id: string | null;
  original_name: string;
  stored_name: string;
  mime: string | null;
  size: number;
  created_at: string;
};

export function getAttachment(id: string): AttachmentRow | undefined {
  return get<AttachmentRow>("SELECT * FROM attachments WHERE id = ?", id);
}

export async function attachmentResponse(
  attachment: AttachmentRow,
): Promise<Response> {
  let bytes: Buffer;
  try {
    bytes = await fs.readFile(uploadPath(attachment.stored_name));
  } catch {
    return Response.json({ ok: false, error: "الملف غير موجود" }, { status: 404 });
  }
  const filename = encodeURIComponent(attachment.original_name);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": attachment.mime || "application/octet-stream",
      "content-length": String(bytes.length),
      "content-disposition": `attachment; filename*=UTF-8''${filename}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
