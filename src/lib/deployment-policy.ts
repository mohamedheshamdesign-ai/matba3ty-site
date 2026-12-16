// Deployment signals come from server configuration, never request headers.
export function validHostedMode(
  staging: boolean,
  prelaunch: boolean,
  environment: Record<string, string | undefined> = process.env,
) {
  const context = environment.CONTEXT;
  if (environment.NETLIFY !== "true" && !context)
    return environment.NODE_ENV !== "production" || staging !== prelaunch;
  if (context === "dev" && environment.NODE_ENV === "development") return true;
  if (context === "production") return prelaunch && !staging;
  if (context === "deploy-preview" || context === "branch-deploy") return staging && !prelaunch;
  return false;
}
