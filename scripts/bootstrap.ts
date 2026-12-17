import { productionOrigin, productionSetupEndpoint } from "../src/lib/production-initialization";
import { z } from "zod";

async function main() {
  const action = process.argv[2] === "--reconcile" ? "reconcile" : process.argv[2] ? "invalid" : "bootstrap";
  if (action === "invalid") throw new Error("Use no argument to set up the owner or --reconcile to complete a confirmed Auth operation.");
  const env = z.object({
    INITIAL_OWNER_EMAIL: z.email().optional(),
    INITIAL_OWNER_USERNAME: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,32}$/).optional(),
    INITIAL_OWNER_PASSWORD: z.string().min(12).max(100).optional(),
  }).safeParse(process.env);
  if (!env.success) throw new Error("Set valid initial-owner details.");
  const endpoint = productionSetupEndpoint(process.env);
  const body = action === "reconcile"
    ? { action, token: process.env.OWNER_SETUP_TOKEN }
    : {
      token: process.env.OWNER_SETUP_TOKEN,
      username: env.data.INITIAL_OWNER_USERNAME,
      email: env.data.INITIAL_OWNER_EMAIL,
      password: env.data.INITIAL_OWNER_PASSWORD,
    };
  if (action === "bootstrap" && (!body.username || !body.email || !body.password))
    throw new Error("Set the initial owner username, email and password.");
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST", redirect: "error",
      headers: { origin: productionOrigin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Protected production setup did not return a response; reconcile before retrying.");
  }
  if (!response.ok)
    throw new Error("Protected production setup failed; inspect the shop state before retrying.");
  console.log(action === "reconcile"
    ? "The exact reserved Auth operation was reconciled. Verify owner access and the forced password change. Customer quote requests are for manual review only; do not treat them as approval to print or dispatch."
    : "Owner setup completed. Verify the forced password change. Customer quote requests are for manual review only; verify real production and price inputs before enabling direct-price products. No payment, printing or dispatch is authorized.");
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Initialization failed.",
  );
  process.exitCode = 1;
});
