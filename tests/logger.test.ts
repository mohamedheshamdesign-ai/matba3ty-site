import test from "node:test";
import assert from "node:assert/strict";
import { errorClass, formatLogEvent, logEvent } from "../lib/logger";

test("log event is a single structured JSON line with category, message and details", () => {
  const lines: string[] = [];
  const original = console.log;
  console.log = (line: string) => {
    lines.push(line);
  };
  try {
    logEvent("backup", "Backup written to /tmp/x", {
      destination: "/tmp/x",
      bytes: 123,
      ok: true,
    });
  } finally {
    console.log = original;
  }
  assert.equal(lines.length, 1);
  const parsed = JSON.parse(lines[0]);
  assert.equal(parsed.category, "backup");
  assert.equal(parsed.message, "Backup written to /tmp/x");
  assert.ok(parsed.ts);
  assert.equal(parsed.details.destination, "/tmp/x");
  assert.equal(parsed.details.bytes, 123);
  assert.equal(parsed.details.ok, true);
});

test("log event without details emits an empty details object", () => {
  const lines: string[] = [];
  const original = console.log;
  console.log = (line: string) => {
    lines.push(line);
  };
  try {
    logEvent("health", "probe ok");
  } finally {
    console.log = original;
  }
  const parsed = JSON.parse(lines[0]);
  assert.equal(Object.keys(parsed).sort().join(","), "category,details,message,ts");
  assert.deepEqual(parsed.details, {});
});

test("error class reduces unknown throwables to a safe string", () => {
  assert.equal(errorClass(new Error("boom")), "Error");
  assert.equal(errorClass("string-failure"), "string-failure");
  assert.equal(errorClass(404), "404");
  assert.equal(errorClass(undefined), "unknown");
});

test("formatLogEvent keeps error details inside the details object", () => {
  const line = formatLogEvent({
    category: "restore",
    message: "Restore failed",
    details: { error: errorClass(new Error("boom")), ok: false },
  });
  const parsed = JSON.parse(line);
  assert.equal(parsed.category, "restore");
  assert.equal(parsed.details.error, "Error");
  assert.equal(parsed.details.ok, false);
});
