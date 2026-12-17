import { expect, test } from "vitest";
import { appendUniqueByKey } from "../src/lib/cart-items";

test("replaying the same fictional reorder response does not duplicate cart items", () => {
  const original = [{ key: "original", product: "fictional-original" }];
  const reordered = [{ key: "reorder-1", product: "fictional-print" }];
  const first = appendUniqueByKey(original, reordered);
  const retry = appendUniqueByKey(first, reordered);
  expect(first).toHaveLength(2);
  expect(retry).toEqual(first);
});

test("reorder cart merge keeps new item keys and skips only previously saved keys", () => {
  const current = [{ key: "existing", product: "fictional-existing" }];
  const additions = [
    { key: "existing", product: "fictional-existing" },
    { key: "new", product: "fictional-reorder" },
    { key: "new", product: "fictional-duplicate-response" },
  ];
  expect(appendUniqueByKey(current, additions)).toEqual([
    current[0], additions[1],
  ]);
});

test("reorder cart merge filters duplicate keys within one server response", () => {
  const additions = [
    { key: "same", product: "fictional-first" },
    { key: "same", product: "fictional-duplicate" },
  ];
  expect(appendUniqueByKey([], additions)).toEqual([additions[0]]);
});
