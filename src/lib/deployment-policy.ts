// Deployment signals come from server configuration, never request headers.
export function validHostedMode(
  staging: boolean,
  prelaunch: boolean,
  environment: Record<string, string | undefined> = process.env,
) {
  const context = environment.CONTEXT;
  const vercel = environment.VERCEL !== undefined || environment.VERCEL_ENV !== undefined;
  const netlify = environment.NETLIFY !== undefined || context !== undefined;
  if (vercel) {
    if (netlify || environment.VERCEL !== "1") return false;
    if (environment.VERCEL_ENV === "production")
      return environment.MATBA3TY_DEMO === undefined && prelaunch && !staging;
    // A Vercel Preview may run the fake-data demo (branch-scoped env) so a
    // redesign can be reviewed without staging secrets or real data.
    if (environment.VERCEL_ENV === "preview")
      return environment.MATBA3TY_DEMO === "true"
        ? !staging && !prelaunch
        : environment.MATBA3TY_DEMO === undefined && staging && !prelaunch;
    return false;
  }
  if (!netlify)
    return environment.NODE_ENV !== "production" || staging !== prelaunch;
  if (environment.NETLIFY !== undefined && environment.NETLIFY !== "true") return false;
  if (environment.MATBA3TY_DEMO !== undefined) return false;
  if (context === "dev" && environment.NODE_ENV === "development") return true;
  if (context === "production") return prelaunch && !staging;
  if (context === "deploy-preview" || context === "branch-deploy") return staging && !prelaunch;
  return false;
}
