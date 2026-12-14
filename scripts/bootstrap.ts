import { createClient } from "@supabase/supabase-js";
import { initialize } from "../src/lib/setup";
import { z } from "zod";

async function main() {
  const env = z
    .object({
      SUPABASE_URL: z.url(),
      SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
      INITIAL_OWNER_EMAIL: z.email(),
      INITIAL_OWNER_USERNAME: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9_-]{3,32}$/),
      INITIAL_OWNER_PASSWORD: z.string().min(12).max(100),
    })
    .safeParse(process.env);
  if (!env.success)
    throw new Error(
      "Set the required server and initial-owner environment variables. Password must be at least 12 characters.",
    );
  const client = createClient(
    env.data.SUPABASE_URL,
    env.data.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
  await initialize(client, {
    username: env.data.INITIAL_OWNER_USERNAME,
    email: env.data.INITIAL_OWNER_EMAIL,
    password: env.data.INITIAL_OWNER_PASSWORD,
  });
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
