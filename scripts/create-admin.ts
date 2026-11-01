import readline from "node:readline";
import { stdin as input, stdout as output } from "node:process";
import { getDb } from "../lib/db";
import { countUsers, createUser } from "../lib/auth";

async function promptAdmin(): Promise<{ email: string; name: string; password: string }> {
  const rl = readline.createInterface({ input, output });
  const queued: string[] = [];
  let waiter: ((line: string) => void) | null = null;

  rl.on("line", (line) => {
    if (waiter) {
      const resolve = waiter;
      waiter = null;
      resolve(line);
    } else {
      queued.push(line);
    }
  });

  const ask = (question: string): Promise<string> => {
    output.write(question);
    if (queued.length > 0) return Promise.resolve(queued.shift() as string);
    return new Promise((resolve) => {
      waiter = resolve;
    });
  };

  try {
    const email = (await ask("Admin email: ")).trim().toLowerCase();
    const name = (await ask("Admin name: ")).trim() || "مدير المطبعة";
    const password = await ask("Password (min 10 chars): ");
    return { email, name, password };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  getDb();

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || "مدير المطبعة";

  const answers = email && password ? { email, name, password } : await promptAdmin();

  if (!answers.email || !answers.password) {
    console.error("Email and password are required.");
    process.exitCode = 1;
    return;
  }

  try {
    await createUser({
      email: answers.email,
      name: answers.name,
      password: answers.password,
      role: "admin",
    });
    console.log(`Admin created: ${answers.email} (total users: ${countUsers()}).`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
