import test from "node:test";
import assert from "node:assert/strict";
import { formatMoney, fromCents, percentOfCents, toCents } from "../lib/money";

test("money helpers round half up to piastres", () => {
  assert.equal(toCents("12.345"), 1235);
  assert.equal(toCents("0.1"), 10);
  assert.equal(toCents(19.99), 1999);
  assert.equal(fromCents(1235), "12.35");
  assert.equal(fromCents(0), "0.00");
});

test("percentages round to the nearest piastre", () => {
  assert.equal(percentOfCents(1000, 12.5), 125);
  assert.equal(percentOfCents(999, 33.333), 333);
});

test("formatted money uses latin digits and the currency label", () => {
  const formatted = formatMoney(123456);
  assert.match(formatted, /1,234\.56/);
  assert.match(formatted, /ج\.م/);
});

test("invalid amounts are rejected", () => {
  assert.throws(() => toCents("abc"));
  assert.throws(() => toCents(""));
});
