import { gate, headers } from "../../src/lib/staging-access.ts";

export default async function preview(request, context) {
  const read = (name) => Netlify.env.get(name) || "";

  const gateMode = read("MATBA3TY_STAGING_GATE");
  const staging = read("NEXT_PUBLIC_MATBA3TY_STAGING");
  const prelaunch = read("NEXT_PUBLIC_MATBA3TY_PRELAUNCH");
  const deployContext = context.deploy?.context;

  // A production setting copied to a preview must never open that preview.
  if (deployContext === "production" && gateMode === "false" &&
      staging === "false" && prelaunch === "true") {
    return context.next();
  }

  if (!["deploy-preview", "branch-deploy"].includes(deployContext) ||
      gateMode !== "true" || staging !== "true" || prelaunch === "true") {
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
