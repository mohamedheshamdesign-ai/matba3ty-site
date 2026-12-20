import type { NextRequest } from "next/server";
import { isPrelaunch } from "@/lib/prelaunch";
import { isStaging, stagingOrigin } from "@/lib/staging";
import { gate } from "@/lib/staging-access";
import { validHostedMode } from "@/lib/deployment-policy";

const denied = () => new Response(null, {
  status: 503,
  headers: {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
  },
});

export function proxy(request: NextRequest) {
  const vercel = process.env.VERCEL !== undefined || process.env.VERCEL_ENV !== undefined;
  if (!vercel) return;
  if (!validHostedMode(isStaging(), isPrelaunch())) return denied();
  if (process.env.VERCEL_ENV === "production") {
    // Canonical host is www. Vercel already redirects the apex at the
    // provider level; this exact-host guard only fires if the apex ever
    // reaches the app, and can never loop (www passes through below).
    if (request.headers.get("host") === "matba3ty.store") {
      const url = new URL(request.url);
      url.protocol = "https:";
      url.host = "www.matba3ty.store";
      return Response.redirect(url, 308);
    }
    return;
  }
  // Branch-scoped demo preview (fake data only) is open behind Vercel's
  // deployment protection / shareable link; staging stays password-gated.
  if (process.env.VERCEL_ENV === "preview" && process.env.MATBA3TY_DEMO === "true" &&
      !isStaging() && !isPrelaunch()) return;
  if (process.env.VERCEL_ENV !== "preview" || !isStaging()) return denied();

  const origin = stagingOrigin();
  const password = process.env.STAGING_PASSWORD ?? "";
  const project = process.env.STAGING_PROJECT_REF ?? "";
  return gate(request, { origin, password, project });
}

export const config = { matcher: "/:path*" };
