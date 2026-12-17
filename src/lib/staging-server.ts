import "server-only";
import { isStaging, stagingOrigin } from "./staging";
import { cookie, validTicket } from "./staging-access";
import { cookies } from "next/headers";
import { isPrelaunch } from "./prelaunch";
import { validHostedMode } from "./deployment-policy";

const approvedPreviewProject = "hqaifsdftuchvtqsjyzf";

export async function hasPreviewAccess() {
  if (!validHostedMode(isStaging(), isPrelaunch())) return false;
  return !isStaging() || validTicket(stagingConfig(), (await cookies()).get(cookie)?.value);
}

export function stagingConfig() {
  const origin = stagingOrigin();
  const project = process.env.STAGING_PROJECT_REF ?? "";
  const password = process.env.STAGING_PASSWORD ?? "";
  const key = process.env.STAGING_SERVICE_ROLE_KEY ?? "";
  if (!isStaging() || process.env.NEXT_PUBLIC_MATBA3TY_PRELAUNCH === "true" ||
      !(/^https:\/\/preview--[a-z0-9-]+\.netlify\.app$/.test(origin) ||
        /^https:\/\/matba3ty-site-[a-z0-9-]+\.vercel\.app$/.test(origin)) ||
       project !== approvedPreviewProject ||
      !/^[a-zA-Z0-9_-]{32,128}$/.test(password) ||
      key.length < 32 || key === password || process.env.MATBA3TY_DEMO ||
      process.env.SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.OWNER_SETUP_TOKEN ||
      process.env.PAYMOB_SECRET_KEY || process.env.PAYMOB_PUBLIC_KEY ||
      process.env.PAYMOB_HMAC_SECRET || process.env.PAYMOB_INTEGRATION_ID ||
      process.env.PAYMOB_VERIFIED === "true") {
    throw new Error("Invalid private staging configuration");
  }
  return { origin, password, project, url: `https://${project}.supabase.co`, key };
}
