import test from "node:test";
import assert from "node:assert/strict";
import { resolveProductPricing } from "../lib/product-pricing";

test("admins can change product pricing freely", () => {
  const toDirect = resolveProductPricing({
    role: "admin",
    submittedMode: "direct",
    submittedRuleId: "rule-1",
    current: { pricing_mode: "quote", pricing_rule_id: null },
  });
  assert.deepEqual(toDirect, { ok: true, mode: "direct", ruleId: "rule-1" });

  const backToQuote = resolveProductPricing({
    role: "admin",
    submittedMode: "quote",
    submittedRuleId: null,
    current: { pricing_mode: "direct", pricing_rule_id: "rule-1" },
  });
  assert.deepEqual(backToQuote, { ok: true, mode: "quote", ruleId: null });
});

test("staff cannot create a directly-priced product", () => {
  const direct = resolveProductPricing({
    role: "staff",
    submittedMode: "direct",
    submittedRuleId: null,
  });
  assert.deepEqual(direct, { ok: false, reason: "forbidden" });

  const linkedRule = resolveProductPricing({
    role: "staff",
    submittedMode: "quote",
    submittedRuleId: "rule-1",
  });
  assert.deepEqual(linkedRule, { ok: false, reason: "forbidden" });

  const quote = resolveProductPricing({
    role: "staff",
    submittedMode: "quote",
    submittedRuleId: null,
  });
  assert.deepEqual(quote, { ok: true, mode: "quote", ruleId: null });
});

test("staff cannot change pricing on an existing product", () => {
  const current = { pricing_mode: "direct", pricing_rule_id: "rule-1" };

  // Keeping the same values while editing other fields is allowed.
  const unchanged = resolveProductPricing({
    role: "staff",
    submittedMode: "direct",
    submittedRuleId: "rule-1",
    current,
  });
  assert.deepEqual(unchanged, { ok: true, mode: "direct", ruleId: "rule-1" });

  // Swapping to a different rule would silently change customer prices.
  const swapRule = resolveProductPricing({
    role: "staff",
    submittedMode: "direct",
    submittedRuleId: "rule-2",
    current,
  });
  assert.deepEqual(swapRule, { ok: false, reason: "forbidden" });

  // Dropping the rule is also a commercial change.
  const removeRule = resolveProductPricing({
    role: "staff",
    submittedMode: "direct",
    submittedRuleId: null,
    current,
  });
  assert.deepEqual(removeRule, { ok: false, reason: "forbidden" });

  // Switching an unpriced product to pricing stays admin-only.
  const enableDirect = resolveProductPricing({
    role: "staff",
    submittedMode: "direct",
    submittedRuleId: "rule-1",
    current: { pricing_mode: "quote", pricing_rule_id: null },
  });
  assert.deepEqual(enableDirect, { ok: false, reason: "forbidden" });

  const linkRule = resolveProductPricing({
    role: "staff",
    submittedMode: "quote",
    submittedRuleId: "rule-1",
    current: { pricing_mode: "quote", pricing_rule_id: null },
  });
  assert.deepEqual(linkRule, { ok: false, reason: "forbidden" });
});

test("unknown roles are treated as staff", () => {
  const decision = resolveProductPricing({
    role: "editor",
    submittedMode: "direct",
    submittedRuleId: "rule-1",
    current: { pricing_mode: "quote", pricing_rule_id: null },
  });
  assert.deepEqual(decision, { ok: false, reason: "forbidden" });
});
