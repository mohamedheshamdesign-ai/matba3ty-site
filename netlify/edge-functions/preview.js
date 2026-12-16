
import { gate, headers } from "../../src/lib/staging-access.ts";

export default async function preview(request, context) {
  const read = (name) => Netlify.env.get(name) || "";

  // Production must remain publicly accessible.
  const gateMode = read("MATBA3TY_STAGING_GATE");

  if (gateMode === "false") {
    return context.next();
  }

  // Fail closed if preview protection is not explicitly configured.
  if (gateMode !== "true") {
    return new Response(null, { status: 503, headers });
  }

  if (read("NEXT_PUBLIC_MATBA3TY_STAGING") !== "true") {
    return new Response(null, { status: 503, headers });
  }

  const decision = await gate(request, {
    origin: read("SITE_URL"),
    project: read("STAGING_PROJECT_REF"),
    password: read("STAGING_PASSWORD"),
  });

  if (decision) return decision;

  const response = await context.next();

  for (const [name, value] of Object.entries(headers)) {
    response.headers.set(name, value);
  }

  return response;
}

export const config = { path: "/*" };
