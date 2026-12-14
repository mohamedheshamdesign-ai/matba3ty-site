import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { importedConfig } from "../src/lib/catalog-import";
import { z } from "zod";

async function main() {
  const env = z
    .object({
      SUPABASE_URL: z.url(),
      SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
      INITIAL_OWNER_EMAIL: z.email(),
      INITIAL_OWNER_USERNAME:z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,32}$/),
      INITIAL_OWNER_PASSWORD: z.string().min(12).max(100),
    })
    .safeParse(process.env);
  if (!env.success)
    throw new Error(
      "Set the required server and initial-owner environment variables. Password must be at least 12 characters.",
    );
  const config=importedConfig();
  const client = createClient(
    env.data.SUPABASE_URL,
    env.data.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
  const existing = await client
    .from("shop_state")
    .select("id")
    .eq("id", 1)
    .maybeSingle();
  if (existing.error)
    throw new Error("Apply the SQL migration and check database access first.");
  if (existing.data)
    throw new Error("Shop already initialized. No data was changed.");
  const created = await client.auth.admin.createUser({
    email: env.data.INITIAL_OWNER_EMAIL,
    password: env.data.INITIAL_OWNER_PASSWORD,
    email_confirm: true,
  });
  if (created.error || !created.data.user)
    throw new Error(
      "Owner creation failed. Check existing Supabase users before retrying.",
    );
  const value = {
    config,
    staff: [
      {
        id: created.data.user.id,
        name: env.data.INITIAL_OWNER_USERNAME,
        username:env.data.INITIAL_OWNER_USERNAME,
        role: "owner",
        permissions: [],
        active: true,
      },
    ],
    orders: [],
    uploads: [],
    audit: [
      {
        id: randomUUID(),
        date: new Date().toISOString(),
        actor: "bootstrap",
        action: "shop.initialized",
        details: "Imported shop listings inactive pending owner review.",
      },
    ],
    priceHistory: [],
  };
  const saved = await client
    .from("shop_state")
    .insert({ id: 1, value, revision: 1 });
  if (saved.error)
    throw new Error(
      "Owner exists but initialization did not finish. Reconcile that user in Supabase before retrying; no automatic deletion occurs.",
    );
  console.log(
    "Shop initialized. Verify all prices and settings in admin before opening checkout. Remove initial-owner variables from the runtime environment.",
  );
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Initialization failed.",
  );
  process.exitCode = 1;
});
