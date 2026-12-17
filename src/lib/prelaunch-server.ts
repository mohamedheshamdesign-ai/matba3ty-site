import "server-only";
import { isPrelaunch } from "./prelaunch";

export function prelaunchConfig() {
  const origin = (process.env.SITE_URL ?? "").replace(/\/$/, "");
  const project = process.env.PRELAUNCH_PROJECT_REF ?? "";
  const key = process.env.PRELAUNCH_SERVICE_ROLE_KEY ?? "";
  const reviewOrigin = process.env.PRELAUNCH_REVIEW_ORIGIN;
  if (!isPrelaunch() || origin !== "https://www.matba3ty.store" ||
      project !== "lzsholmnnqjuloakzzjb" || key.length < 32 ||
      process.env.NEXT_PUBLIC_MATBA3TY_STAGING === "true" ||
      process.env.MATBA3TY_DEMO || process.env.STAGING_PROJECT_REF ||
      process.env.STAGING_SERVICE_ROLE_KEY || process.env.STAGING_PASSWORD ||
      process.env.SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.OWNER_SETUP_TOKEN ||
      process.env.PAYMOB_VERIFIED === "true" ||
      (reviewOrigin !== undefined && reviewOrigin !== "https://prelaunch-review--matba3ty-demo-f1562b86.netlify.app")) {
    throw new Error("Invalid public pre-launch configuration");
  }
  return { origin, reviewOrigin, project, key, url: `https://${project}.supabase.co` };
}
