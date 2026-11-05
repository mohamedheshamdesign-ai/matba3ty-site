"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireAdmin } from "@/lib/auth";
import { transaction } from "@/lib/db";
import {
  addPaperPrice,
  getPricingData,
  isPricingDataKind,
  saveFinishing,
  saveMachine,
  savePaper,
  saveRounding,
  saveTable,
  validateFinishing,
  validateMachine,
  validatePaper,
  validatePaperPrice,
  validateRounding,
  validateTable,
  type FieldErrors,
  type PricingDataKind,
} from "@/lib/pricing-admin";
import { formString } from "@/lib/validation";

const ENTITY: Record<PricingDataKind, string> = {
  papers: "paper",
  machines: "machine",
  finishing: "finishing_op",
  tables: "price_table",
  rounding: "rounding_policy",
};

function fail(kind: PricingDataKind, id: string, errors: FieldErrors): never {
  const field = Object.keys(errors)[0] ?? "form";
  const message = (errors[field] ?? "بيانات غير صالحة").slice(0, 300);
  const base = id
    ? `/admin/pricing/data/${kind}/${encodeURIComponent(id)}`
    : `/admin/pricing/data/${kind}/new`;
  redirect(
    `${base}?error=${encodeURIComponent(field)}&message=${encodeURIComponent(message)}`,
  );
}

export async function savePricingDataAction(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const kindValue = formString(formData, "kind", 20);
  if (!isPricingDataKind(kindValue)) redirect("/admin/pricing/data");
  const kind = kindValue;
  const id = formString(formData, "id", 64);
  const active = formData.get("active") === "on";

  if (id && !getPricingData(kind, id)) {
    redirect(`/admin/pricing/data/${kind}?error=missing`);
  }

  let savedId = "";
  let action = "";
  let details: unknown = { active };

  if (kind === "papers") {
    const validated = validatePaper({
      name: formString(formData, "name", 200),
      type: formString(formData, "type", 100),
      gsm: formString(formData, "gsm", 20),
      widthCm: formString(formData, "width_cm", 20),
      heightCm: formString(formData, "height_cm", 20),
      unit: formString(formData, "unit", 10),
      sheetsPerUnit: formString(formData, "sheets_per_unit", 20),
      supplier: formString(formData, "supplier", 200),
      notes: formString(formData, "notes", 2000),
      active,
    });
    if (!validated.ok) fail(kind, id, validated.errors);
    action = id ? "pricing.paper.update" : "pricing.paper.create";
    details = {
      name: validated.value.name,
      unit: validated.value.unit,
      active,
    };
    transaction(() => {
      savedId = savePaper(id || null, validated.value);
      audit({
        actorId: user.id,
        actorEmail: user.email,
        action,
        entity: ENTITY[kind],
        entityId: savedId,
        details,
      });
    });
  } else if (kind === "machines") {
    const validated = validateMachine({
      name: formString(formData, "name", 200),
      method: formString(formData, "method", 100),
      plateRuleJson: formString(formData, "plate_rule_json", 40000),
      printRuleJson: formString(formData, "print_rule_json", 40000),
      active,
    });
    if (!validated.ok) fail(kind, id, validated.errors);
    action = id ? "pricing.machine.update" : "pricing.machine.create";
    details = { name: validated.value.name, active };
    transaction(() => {
      savedId = saveMachine(id || null, validated.value);
      audit({
        actorId: user.id,
        actorEmail: user.email,
        action,
        entity: ENTITY[kind],
        entityId: savedId,
        details,
      });
    });
  } else if (kind === "finishing") {
    const validated = validateFinishing({
      name: formString(formData, "name", 200),
      method: formString(formData, "method", 100),
      fixed: formString(formData, "fixed", 20),
      perSheet: formString(formData, "per_sheet", 20),
      perUnit: formString(formData, "per_unit", 20),
      perOperation: formString(formData, "per_operation", 20),
      minCharge: formString(formData, "min_charge", 20),
      repeatMode: formString(formData, "repeat_mode", 20),
      tierBasis: formString(formData, "tier_basis", 20),
      tierPriceType: formString(formData, "tier_price_type", 20),
      tiersJson: formString(formData, "tiers_json", 60000),
      active,
    });
    if (!validated.ok) fail(kind, id, validated.errors);
    action = id ? "pricing.finishing.update" : "pricing.finishing.create";
    details = { name: validated.value.name, active };
    transaction(() => {
      savedId = saveFinishing(id || null, validated.value);
      audit({
        actorId: user.id,
        actorEmail: user.email,
        action,
        entity: ENTITY[kind],
        entityId: savedId,
        details,
      });
    });
  } else if (kind === "tables") {
    const validated = validateTable({
      name: formString(formData, "name", 200),
      priceType: formString(formData, "price_type", 20),
      valueType: formString(formData, "value_type", 20),
      entriesJson: formString(formData, "entries_json", 60000),
      active,
    });
    if (!validated.ok) fail(kind, id, validated.errors);
    action = id ? "pricing.table.update" : "pricing.table.create";
    details = {
      name: validated.value.name,
      priceType: validated.value.priceType,
      active,
    };
    transaction(() => {
      savedId = saveTable(id || null, validated.value);
      audit({
        actorId: user.id,
        actorEmail: user.email,
        action,
        entity: ENTITY[kind],
        entityId: savedId,
        details,
      });
    });
  } else {
    const validated = validateRounding({
      name: formString(formData, "name", 200),
      mode: formString(formData, "mode", 30),
      increment: formString(formData, "increment", 20),
      bandsJson: formString(formData, "bands_json", 60000),
      active,
    });
    if (!validated.ok) fail(kind, id, validated.errors);
    action = id ? "pricing.rounding.update" : "pricing.rounding.create";
    details = { name: validated.value.name, mode: validated.value.mode, active };
    transaction(() => {
      savedId = saveRounding(id || null, validated.value);
      audit({
        actorId: user.id,
        actorEmail: user.email,
        action,
        entity: ENTITY[kind],
        entityId: savedId,
        details,
      });
    });
  }

  revalidatePath("/admin/pricing/data");
  revalidatePath(`/admin/pricing/data/${kind}`);
  revalidatePath(`/admin/pricing/data/${kind}/${savedId}`);
  revalidatePath("/admin/pricing");
  redirect(`/admin/pricing/data/${kind}/${savedId}?saved=1`);
}

export async function addPaperPriceAction(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const paperId = formString(formData, "paper_id", 64);
  if (!paperId || !getPricingData("papers", paperId)) {
    redirect("/admin/pricing/data/papers?error=missing");
  }
  const validated = validatePaperPrice({
    price: formString(formData, "price", 30),
    effectiveFrom: formString(formData, "effective_from", 10),
  });
  if (!validated.ok) {
    const field = Object.keys(validated.errors)[0] ?? "price";
    const message = (validated.errors[field] ?? "بيانات غير صالحة").slice(0, 300);
    redirect(
      `/admin/pricing/data/papers/${encodeURIComponent(paperId)}?error=${encodeURIComponent(
        field,
      )}&message=${encodeURIComponent(message)}`,
    );
  }

  transaction(() => {
    addPaperPrice(paperId, validated.value);
    audit({
      actorId: user.id,
      actorEmail: user.email,
      action: "pricing.paper_price.create",
      entity: "paper",
      entityId: paperId,
      details: {
        price: validated.value.price,
        effectiveFrom: validated.value.effectiveFrom,
      },
    });
  });

  revalidatePath("/admin/pricing/data/papers");
  revalidatePath(`/admin/pricing/data/papers/${paperId}`);
  revalidatePath("/admin/pricing");
  redirect(`/admin/pricing/data/papers/${encodeURIComponent(paperId)}?saved=price`);
}
