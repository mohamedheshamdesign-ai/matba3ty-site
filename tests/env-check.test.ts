import test from "node:test";
import assert from "node:assert/strict";
import { validateProductionEnv } from "../lib/env-check";

const VALID_PROD_ENV = {
  SESSION_SECRET: "a".repeat(64),
  NEXT_PUBLIC_SITE_URL: "https://www.matba3ty.store",
  TRUSTED_ORIGINS: "https://matba3ty.store",
  DATABASE_PATH: "/var/lib/matba3ty/matba3ty.db",
  UPLOAD_DIR: "/var/lib/matba3ty/uploads",
  MAX_UPLOAD_MB: "15",
};

test("a fully configured production environment produces no problems", () => {
  assert.deepEqual(validateProductionEnv(VALID_PROD_ENV, "production"), {
    errors: [],
    warnings: [],
  });
});

test("development never fails on missing production variables", () => {
  assert.deepEqual(validateProductionEnv({}, "development"), {
    errors: [],
    warnings: [],
  });
  assert.deepEqual(validateProductionEnv({}, "test"), {
    errors: [],
    warnings: [],
  });
});

test("production warns about missing fallback-backed variables", () => {
  const result = validateProductionEnv({}, "production");
  assert.equal(result.errors.length, 0);
  assert.ok(result.warnings.some((w) => w.includes("SESSION_SECRET")));
  assert.ok(result.warnings.some((w) => w.includes("NEXT_PUBLIC_SITE_URL")));
  assert.ok(result.warnings.some((w) => w.includes("TRUSTED_ORIGINS")));
  assert.ok(result.warnings.some((w) => w.includes("DATABASE_PATH")));
  assert.ok(result.warnings.some((w) => w.includes("UPLOAD_DIR")));
});

test("a too-short SESSION_SECRET is an error in production", () => {
  const result = validateProductionEnv(
    { ...VALID_PROD_ENV, SESSION_SECRET: "tiny-secret-xyz" },
    "production",
  );
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /SESSION_SECRET/);
  // The reported problem must not contain the secret value.
  assert.ok(!result.errors[0].includes("tiny-secret-xyz"));
});

test("a short SESSION_SECRET is also an error outside production", () => {
  const result = validateProductionEnv(
    { ...VALID_PROD_ENV, SESSION_SECRET: "x".repeat(31) },
    "development",
  );
  assert.equal(result.errors.length, 1);
});

test("exactly 32 characters is accepted for SESSION_SECRET", () => {
  const result = validateProductionEnv(
    { ...VALID_PROD_ENV, SESSION_SECRET: "x".repeat(32) },
    "production",
  );
  assert.equal(result.errors.length, 0);
});

test("invalid NEXT_PUBLIC_SITE_URL is an error", () => {
  for (const value of ["not-a-url", "ftp://shop.example.com", "/relative"]) {
    const result = validateProductionEnv(
      { ...VALID_PROD_ENV, NEXT_PUBLIC_SITE_URL: value },
      "production",
    );
    assert.equal(result.errors.length, 1, value);
    assert.match(result.errors[0], /NEXT_PUBLIC_SITE_URL/);
  }
});

test("non-https NEXT_PUBLIC_SITE_URL is an error in production but ok in development", () => {
  const prod = validateProductionEnv(
    { ...VALID_PROD_ENV, NEXT_PUBLIC_SITE_URL: "http://shop.example.com" },
    "production",
  );
  assert.equal(prod.errors.length, 1);

  const dev = validateProductionEnv(
    { ...VALID_PROD_ENV, NEXT_PUBLIC_SITE_URL: "http://localhost:3000" },
    "development",
  );
  assert.equal(dev.errors.length, 0);
});

test("invalid TRUSTED_ORIGINS entries are errors", () => {
  const result = validateProductionEnv(
    {
      ...VALID_PROD_ENV,
      TRUSTED_ORIGINS: "https://shop.example.com, not-a-url ftp://x.example",
    },
    "production",
  );
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /TRUSTED_ORIGINS/);
  // Count is reported; the number and variable name are safe to log.
  assert.match(result.errors[0], /2 invalid entries/);
});

test("TRUSTED_ORIGINS accepts comma/space separated valid origins", () => {
  const result = validateProductionEnv(
    {
      ...VALID_PROD_ENV,
      TRUSTED_ORIGINS:
        "https://shop.example.com, https://admin.example.com  http://127.0.0.1:3211",
    },
    "production",
  );
  assert.deepEqual(result.errors, []);
});

test("MAX_UPLOAD_MB outside the supported range is a warning, not an error", () => {
  for (const value of ["0", "101", "abc", "-5"]) {
    const result = validateProductionEnv(
      { ...VALID_PROD_ENV, MAX_UPLOAD_MB: value },
      "production",
    );
    assert.equal(result.errors.length, 0, value);
    assert.equal(result.warnings.length, 1, value);
    assert.match(result.warnings[0], /MAX_UPLOAD_MB/);
  }
});

test("relative DATABASE_PATH/UPLOAD_DIR produce warnings in production only", () => {
  const prod = validateProductionEnv(
    { ...VALID_PROD_ENV, DATABASE_PATH: "var/matba3ty.db" },
    "production",
  );
  assert.equal(prod.errors.length, 0);
  assert.ok(prod.warnings.some((w) => w.includes("DATABASE_PATH")));

  const dev = validateProductionEnv(
    { ...VALID_PROD_ENV, DATABASE_PATH: "var/matba3ty.db" },
    "development",
  );
  assert.deepEqual(dev, { errors: [], warnings: [] });
});

test("multiple problems are collected in one pass", () => {
  const result = validateProductionEnv(
    {
      SESSION_SECRET: "short",
      NEXT_PUBLIC_SITE_URL: "nope",
      TRUSTED_ORIGINS: "bad",
    },
    "production",
  );
  assert.equal(result.errors.length, 3);
  assert.ok(result.warnings.length >= 2);
});
