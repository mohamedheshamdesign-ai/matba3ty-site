import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError } from "./security";
import { hasPreviewAccess } from "./staging-server";

export function json(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export async function body(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 1024 * 1024)
    throw new HttpError(413, "راجع البيانات وحاول تاني.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "راجع البيانات وحاول تاني.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > 1024 * 1024) {
      await reader.cancel();
      throw new HttpError(413, "راجع البيانات وحاول تاني.");
    }
    chunks.push(part.value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "راجع البيانات وحاول تاني.");
  }
}
export async function handle(
  operation: () => Promise<Response>,
): Promise<Response> {
  try {
    if (!(await hasPreviewAccess())) return json({error:"المعاينة خاصة."}, 401);
    return await operation();
  } catch (error) {
    if (error instanceof HttpError)
      return json({ error: error.message }, error.status);
    if (error instanceof ZodError)
      return json(
        {
          error: "راجع البيانات وحاول تاني.",
          issues: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        400,
      );
    return json({ error: "راجع البيانات وحاول تاني." }, 503);
  }
}
