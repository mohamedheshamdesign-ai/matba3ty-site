/**
 * Decides who may change how a product is priced.
 *
 * Linking a published pricing rule (or switching a product to `direct`) is the
 * moment real prices become visible to customers. That is a commercial
 * decision, so it is reserved for the `admin` role. Staff can still edit every
 * other product field.
 *
 * Kept as a pure function so the rule can be unit-tested without running a
 * Next.js server action.
 */
export type ProductPricingMode = "direct" | "quote";

export type CurrentPricing = {
  pricing_mode: string;
  pricing_rule_id: string | null;
};

export type PricingDecision =
  | { ok: true; mode: ProductPricingMode; ruleId: string | null }
  | { ok: false; reason: "forbidden" };

function normalizeMode(value: string): ProductPricingMode {
  return value === "direct" ? "direct" : "quote";
}

export function resolveProductPricing(input: {
  role: string;
  submittedMode: string;
  submittedRuleId: string | null;
  /** Omitted when creating a brand-new product. */
  current?: CurrentPricing | null;
}): PricingDecision {
  const submittedRuleId = input.submittedRuleId || null;

  if (input.role === "admin") {
    return {
      ok: true,
      mode: normalizeMode(input.submittedMode),
      ruleId: submittedRuleId,
    };
  }

  const current = input.current ?? null;
  if (!current) {
    // Creating a product: staff may only create quote-based products.
    if (normalizeMode(input.submittedMode) === "direct" || submittedRuleId) {
      return { ok: false, reason: "forbidden" };
    }
    return { ok: true, mode: "quote", ruleId: null };
  }

  // Editing an existing product: staff must leave both fields untouched.
  const unchanged =
    normalizeMode(input.submittedMode) === normalizeMode(current.pricing_mode) &&
    submittedRuleId === (current.pricing_rule_id || null);
  if (!unchanged) {
    return { ok: false, reason: "forbidden" };
  }

  return {
    ok: true,
    mode: normalizeMode(current.pricing_mode),
    ruleId: current.pricing_rule_id || null,
  };
}
