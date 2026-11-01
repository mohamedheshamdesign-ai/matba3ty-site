"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireAdmin, requireUser } from "@/lib/auth";
import { nowIso, run } from "@/lib/db";
import {
  getPricingRule,
  validatePricingRule,
} from "@/lib/pricing/service";
import { formString, safeJson } from "@/lib/validation";

const STRATEGIES = new Set(["detailed", "table", "hybrid"]);

export async function savePricingRuleAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = formString(formData, "id", 64);
  const current = getPricingRule(id);
  if (!current) redirect("/admin/pricing");

  const name = formString(formData, "name", 160);
  const strategy = formString(formData, "strategy", 30);
  const notes = formString(formData, "notes", 2000);
  const configRaw = formString(formData, "config_json", 60000);
  const fail = (code: string) => redirect(`/admin/pricing/${id}?error=${code}`);

  if (name.length < 2) fail("name");
  if (!STRATEGIES.has(strategy)) fail("strategy");

  let config: Record<string, unknown>;
  try {
    const parsed = JSON.parse(configRaw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      fail("config");
      return;
    }
    config = parsed as Record<string, unknown>;
  } catch {
    fail("config");
    return;
  }

  const normalizedCurrent = safeJson<Record<string, unknown>>(current.config_json, {});
  const changed =
    strategy !== current.strategy ||
    JSON.stringify(config) !== JSON.stringify(normalizedCurrent);
  const nextVersion = changed ? current.version + 1 : current.version;
  const nextStatus = changed ? "draft" : current.status;

  run(
    `UPDATE pricing_rules
     SET name = ?, strategy = ?, status = ?, version = ?, config_json = ?, notes = ?,
         updated_at = ?, published_at = ?
     WHERE id = ?`,
    name,
    strategy,
    nextStatus,
    nextVersion,
    JSON.stringify(config, null, 2),
    notes || null,
    nowIso(),
    changed ? null : current.published_at,
    id,
  );

  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "pricing.save",
    entity: "pricing_rule",
    entityId: id,
    details: { name, strategy, changed, version: nextVersion, status: nextStatus },
  });
  revalidatePath("/admin/pricing");
  revalidatePath(`/admin/pricing/${id}`);
  redirect(
    `/admin/pricing/${id}?saved=${changed ? "draft" : "saved"}`,
  );
}

export async function publishPricingRuleAction(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const id = formString(formData, "id", 64);
  const rule = getPricingRule(id);
  if (!rule) redirect("/admin/pricing");
  const issues = validatePricingRule(id);
  if (issues.length > 0) redirect(`/admin/pricing/${id}?error=validation`);

  run(
    `UPDATE pricing_rules SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?`,
    nowIso(),
    nowIso(),
    id,
  );
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "pricing.publish",
    entity: "pricing_rule",
    entityId: id,
    details: { name: rule.name, version: rule.version },
  });
  revalidatePath("/admin/pricing");
  revalidatePath(`/admin/pricing/${id}`);
  redirect(`/admin/pricing/${id}?saved=published`);
}

export async function unpublishPricingRuleAction(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const id = formString(formData, "id", 64);
  const rule = getPricingRule(id);
  if (!rule) redirect("/admin/pricing");

  run(
    `UPDATE pricing_rules SET status = 'draft', published_at = NULL, updated_at = ? WHERE id = ?`,
    nowIso(),
    id,
  );
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "pricing.unpublish",
    entity: "pricing_rule",
    entityId: id,
    details: { name: rule.name, version: rule.version },
  });
  revalidatePath("/admin/pricing");
  revalidatePath(`/admin/pricing/${id}`);
  redirect(`/admin/pricing/${id}?saved=unpublished`);
}

export async function createPricingRuleAction(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const name = formString(formData, "name", 160);
  const strategy = formString(formData, "strategy", 30);
  if (name.length < 2) redirect("/admin/pricing/new?error=name");
  if (!STRATEGIES.has(strategy)) redirect("/admin/pricing/new?error=strategy");

  const id = crypto.randomUUID();
  const now = nowIso();
  const config = {
    product: { strategy, multiplier: "" },
    paperId: null,
    machineId: null,
    tableId: null,
    roundingPolicyId: null,
  };
  run(
    `INSERT INTO pricing_rules
      (id, name, strategy, status, version, config_json, notes, created_at, updated_at, published_at)
     VALUES (?, ?, ?, 'draft', 1, ?, NULL, ?, ?, NULL)`,
    id,
    name,
    strategy,
    JSON.stringify(config, null, 2),
    now,
    now,
  );
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "pricing.create",
    entity: "pricing_rule",
    entityId: id,
    details: { name, strategy },
  });
  revalidatePath("/admin/pricing");
  redirect(`/admin/pricing/${id}`);
}
