import test from "node:test";
import assert from "node:assert/strict";
import { rejectUntrustedOrigin } from "../lib/api-origin-guard";
import {
  evaluateStateChangeOrigin,
  isLoopbackOrigin,
  normalizeOrigin,
  trustedOriginsFromEnv,
} from "../lib/request-origin";

const PROD_TRUSTED = ["https://shop.example.com"];

function decide(
  overrides: Partial<Parameters<typeof evaluateStateChangeOrigin>[0]> = {},
) {
  return evaluateStateChangeOrigin({
    method: "POST",
    origin: "https://shop.example.com",
    referer: null,
    nodeEnv: "production",
    trustedOrigins: PROD_TRUSTED,
    ...overrides,
  });
}

test("origin normalization keeps scheme/host/port and drops paths", () => {
  assert.equal(
    normalizeOrigin("https://Shop.Example.com:443/checkout?x=1"),
    "https://shop.example.com",
  );
  assert.equal(
    normalizeOrigin("http://localhost:3000/products"),
    "http://localhost:3000",
  );
  assert.equal(normalizeOrigin("null"), null);
  assert.equal(normalizeOrigin(""), null);
  assert.equal(normalizeOrigin("javascript:alert(1)"), null);
  assert.equal(normalizeOrigin("not a url"), null);
});

test("trusted origins are read from both env variables and split safely", () => {
  assert.deepEqual(
    trustedOriginsFromEnv({
      TRUSTED_ORIGINS:
        "https://shop.example.com, https://admin.example.com  https://cdn.example.com",
      NEXT_PUBLIC_SITE_URL: "https://www.example.com",
    }),
    [
      "https://shop.example.com",
      "https://admin.example.com",
      "https://cdn.example.com",
      "https://www.example.com",
    ],
  );
  assert.deepEqual(trustedOriginsFromEnv({}), []);
});

test("read-only methods are never blocked", () => {
  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    assert.deepEqual(
      decide({ method, origin: "https://evil.example", referer: null }),
      { ok: true, source: "none", origin: null },
    );
  }
});

test("production accepts only the explicit allowlist", () => {
  assert.deepEqual(decide(), {
    ok: true,
    source: "origin",
    origin: "https://shop.example.com",
  });
  assert.deepEqual(decide({ origin: "https://evil.example" }), {
    ok: false,
    reason: "untrusted",
  });
  // Same host, different scheme or port is a different origin.
  assert.deepEqual(decide({ origin: "http://shop.example.com" }), {
    ok: false,
    reason: "untrusted",
  });
  assert.deepEqual(decide({ origin: "https://shop.example.com:8443" }), {
    ok: false,
    reason: "untrusted",
  });
});

test("production does not trust loopback unless it is configured", () => {
  assert.deepEqual(
    decide({
      origin: "http://127.0.0.1:3211",
      trustedOrigins: PROD_TRUSTED,
    }),
    { ok: false, reason: "untrusted" },
  );
  assert.deepEqual(
    decide({
      origin: "http://127.0.0.1:3211",
      trustedOrigins: ["http://127.0.0.1:3211"],
    }),
    { ok: true, source: "origin", origin: "http://127.0.0.1:3211" },
  );
});

test("development allows loopback but not arbitrary external origins", () => {
  assert.deepEqual(
    decide({
      nodeEnv: "development",
      origin: "http://localhost:3000",
      trustedOrigins: [],
    }),
    { ok: true, source: "origin", origin: "http://localhost:3000" },
  );
  assert.deepEqual(
    decide({
      nodeEnv: "development",
      origin: "http://[::1]:3000",
      trustedOrigins: [],
    }),
    { ok: true, source: "origin", origin: "http://[::1]:3000" },
  );
  assert.deepEqual(
    decide({
      nodeEnv: "development",
      origin: "https://evil.example",
      trustedOrigins: [],
    }),
    { ok: false, reason: "untrusted" },
  );
  assert.equal(isLoopbackOrigin("http://127.0.0.1:9999"), true);
  assert.equal(isLoopbackOrigin("https://localhost.evil.example"), false);
});

test("null and malformed Origin headers are invalid", () => {
  for (const origin of ["null", "not-a-url", "file:///etc/passwd"]) {
    assert.deepEqual(decide({ origin }), { ok: false, reason: "invalid" });
  }
});

test("Referer is used only when Origin is absent", () => {
  assert.deepEqual(decide({ origin: null, referer: "https://shop.example.com/cart" }), {
    ok: true,
    source: "referer",
    origin: "https://shop.example.com",
  });
  assert.deepEqual(decide({ origin: null, referer: "https://evil.example/page" }), {
    ok: false,
    reason: "untrusted",
  });
  assert.deepEqual(decide({ origin: null, referer: "about:client" }), {
    ok: false,
    reason: "invalid",
  });
  // A trusted Referer must not override an explicitly bad Origin.
  assert.deepEqual(
    decide({
      origin: "https://evil.example",
      referer: "https://shop.example.com/cart",
    }),
    { ok: false, reason: "untrusted" },
  );
});

test("missing Origin and Referer fails closed", () => {
  assert.deepEqual(decide({ origin: null, referer: null }), {
    ok: false,
    reason: "missing",
  });
  assert.deepEqual(decide({ origin: "  ", referer: "  " }), {
    ok: false,
    reason: "missing",
  });
});

test("the runtime guard accepts same-origin and rejects untrusted requests", async () => {
  const env = {
    NODE_ENV: "production",
    TRUSTED_ORIGINS: "https://shop.example.com",
  };

  const sameOrigin = new Request("https://shop.example.com/api/quotes", {
    method: "POST",
    headers: { origin: "https://shop.example.com" },
  });
  assert.equal(rejectUntrustedOrigin(sameOrigin, env), null);

  const crossOrigin = new Request("https://shop.example.com/api/quotes", {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  const blocked = rejectUntrustedOrigin(crossOrigin, env);
  assert.ok(blocked);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get("cache-control"), "no-store");
  assert.deepEqual(await blocked.json(), {
    ok: false,
    error: "طلب غير موثوق المصدر.",
    code: "UNTRUSTED_ORIGIN",
  });
});

test("spoofed forwarded-host headers do not grant trust", () => {
  const env = {
    NODE_ENV: "production",
    TRUSTED_ORIGINS: "https://shop.example.com",
  };

  const spoofedHost = new Request("http://internal:3000/api/orders", {
    method: "POST",
    headers: {
      origin: "https://evil.example",
      "x-forwarded-host": "shop.example.com",
      "x-forwarded-proto": "https",
    },
  });
  assert.equal(rejectUntrustedOrigin(spoofedHost, env)?.status, 403);

  const forgedHostOnTrusted = new Request("http://internal:3000/api/orders", {
    method: "POST",
    headers: {
      origin: "https://shop.example.com",
      "x-forwarded-host": "evil.example",
    },
  });
  assert.equal(rejectUntrustedOrigin(forgedHostOnTrusted, env), null);
});
