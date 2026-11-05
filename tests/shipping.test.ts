import test from "node:test";
import assert from "node:assert/strict";
import { estimateShippingFromSettings } from "../lib/settings";

const base = {
  currency: "EGP",
  shippingMode: "quote",
  shippingFlat: "0",
  freeShippingFrom: "",
};

test("shipping estimate matches order creation rules", () => {
  const quote = estimateShippingFromSettings(base, 50_000);
  assert.deepEqual(quote, {
    mode: "quote",
    cents: 0,
    freeByThreshold: false,
    thresholdCents: null,
    quote: true,
  });

  const flat = estimateShippingFromSettings(
    { ...base, shippingMode: "flat", shippingFlat: "50" },
    10_000,
  );
  assert.equal(flat.mode, "flat");
  assert.equal(flat.quote, false);
  assert.equal(flat.cents, 5_000);
  assert.equal(flat.freeByThreshold, false);

  const free = estimateShippingFromSettings(
    {
      ...base,
      shippingMode: "flat",
      shippingFlat: "50",
      freeShippingFrom: "100",
    },
    10_000,
  );
  assert.equal(free.cents, 0);
  assert.equal(free.freeByThreshold, true);
  assert.equal(free.thresholdCents, 10_000);

  const below = estimateShippingFromSettings(
    {
      ...base,
      shippingMode: "flat",
      shippingFlat: "50",
      freeShippingFrom: "100",
    },
    9_999,
  );
  assert.equal(below.cents, 5_000);
  assert.equal(below.freeByThreshold, false);
});

test("invalid shipping settings fall back safely", () => {
  const invalidFlat = estimateShippingFromSettings(
    { ...base, shippingMode: "flat", shippingFlat: "-20" },
    10_000,
  );
  assert.equal(invalidFlat.cents, 0);

  const invalidThreshold = estimateShippingFromSettings(
    {
      ...base,
      shippingMode: "flat",
      shippingFlat: "30",
      freeShippingFrom: "abc",
    },
    10_000,
  );
  assert.equal(invalidThreshold.cents, 3_000);
  assert.equal(invalidThreshold.thresholdCents, null);

  // Unknown modes are treated as "quote" so we never invent a charge.
  const unknownMode = estimateShippingFromSettings(
    { ...base, shippingMode: "free", shippingFlat: "30" },
    10_000,
  );
  assert.equal(unknownMode.mode, "quote");
  assert.equal(unknownMode.cents, 0);
});
