import { getDb } from "../lib/db";
import { seedBaseData } from "../lib/seed";
import { createUser, countUsers } from "../lib/auth";

async function main(): Promise<void> {
  getDb();
  const result = seedBaseData();
  console.log(
    `Seed complete: ${result.categories} categories, ${result.products} catalog entries (${result.inserted} new).`,
  );

  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password && countUsers() === 0) {
    await createUser({
      email,
      name: process.env.ADMIN_NAME || "مدير المطبعة",
      password,
      role: "admin",
    });
    console.log(`Admin account created for ${email}.`);
  } else if (countUsers() === 0) {
    console.log(
      "No admin account yet. Run `npm run admin:create` to create one.",
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
