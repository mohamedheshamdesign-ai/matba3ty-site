import test from "node:test";
import assert from "node:assert/strict";
import { evaluateHealth } from "../lib/health";

const NOW = new Date("2026-11-04T00:00:00.000Z");

test("healthy database returns status ok with HTTP 200", () => {
  const { httpStatus, payload } = evaluateHealth({
    databaseOk: true,
    version: "0.1.0",
    now: NOW,
    uptimeSeconds: 42,
  });
  assert.equal(httpStatus, 200);
  assert.deepEqual(payload, {
    status: "ok",
    timestamp: "2026-11-04T00:00:00.000Z",
    version: "0.1.0",
    uptimeSeconds: 42,
    checks: { database: "ok" },
  });
});

test("failed database returns degraded with HTTP 503 and no error details", () => {
  const { httpStatus, payload } = evaluateHealth({
    databaseOk: false,
    version: "0.1.0",
    now: NOW,
    uptimeSeconds: 7,
  });
  assert.equal(httpStatus, 503);
  assert.equal(payload.status, "degraded");
  assert.equal(payload.checks.database, "error");
  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes("Error:"));
  assert.ok(!serialized.includes("/var/"));
  assert.ok(!serialized.includes("secret"));
});

test("missing version falls back to unknown and negative uptime is clamped", () => {
  const { payload } = evaluateHealth({
    databaseOk: true,
    version: "",
    now: NOW,
    uptimeSeconds: -10,
  });
  assert.equal(payload.version, "unknown");
  assert.equal(payload.uptimeSeconds, 0);
});
