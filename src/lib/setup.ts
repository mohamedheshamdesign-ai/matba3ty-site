import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { importedConfig } from "./catalog-import";

export const ownerInput = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{3,32}$/),
  email: z.email(),
  password: z.string().min(12).max(100),
});
export async function needsSetup(client: SupabaseClient) {
  const existing = await client
    .from("shop_state")
    .select("id,value")
    .eq("id", 1)
    .maybeSingle();
  if (existing.error)
    throw new Error("Apply the SQL migration and check database access first.");
  if (!existing.data) return true;
  if (!existing.data.value) return false;
  const value = existing.data.value as { staff?: unknown } | null;
  const staff = Array.isArray(value?.staff) ? value.staff : [];
  return !staff.some(
    (person) =>
      person &&
      typeof person === "object" &&
      "role" in person &&
      person.role === "owner",
  );
}
export async function initialize(client: SupabaseClient, raw: unknown) {
  const owner = ownerInput.parse(raw);
  if (!(await needsSetup(client))) throw new Error("Shop already initialized.");
  const created = await client.auth.admin.createUser({
    email: owner.email,
    password: owner.password,
    email_confirm: true,
  });
  if (created.error || !created.data.user)
    throw new Error(
      "Check the recovery email and existing Supabase users before retrying.",
    );
  const existing = await client
    .from("shop_state")
    .select("value,revision")
    .eq("id", 1)
    .maybeSingle();
  if (existing.error) throw new Error("Check database access before retrying.");
  const current = existing.data?.value as Record<string, unknown> | undefined;
  const value = {
    ...(current ?? {}),
    config: current?.config ?? importedConfig(),
    staff: [
      ...(Array.isArray(current?.staff) ? current.staff : []),
      {
        id: created.data.user.id,
        name: owner.username,
        username: owner.username,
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
        details: "Imported offers await owner review.",
      },
    ],
    priceHistory: [],
  };
  const saved = existing.data
    ? await client
        .from("shop_state")
        .update({ value, revision: (existing.data.revision as number) + 1 })
        .eq("id", 1)
    : await client.from("shop_state").insert({ id: 1, value, revision: 1 });
  if (saved.error)
    throw new Error(
      "The owner exists. Reconcile the Auth user and shop record before retrying.",
    );
}
