import { expect, test } from "vitest";
import { validateProductionRuntime } from "../scripts/netlify-runtime-policy.cjs";

const secret = "fictional-service-key-for-local-tests-only";
function inventory(changes: Record<string, string> = {}) {
  return Object.entries({
    NEXT_PUBLIC_MATBA3TY_PRELAUNCH: "true", NEXT_PUBLIC_MATBA3TY_STAGING: "false",
    MATBA3TY_STAGING_GATE: "false", SITE_URL: "https://www.matba3ty.store",
    PRELAUNCH_PROJECT_REF: "lzsholmnnqjuloakzzjb", PRELAUNCH_SERVICE_ROLE_KEY: secret,
    ...changes,
  }).map(([key, value]) => ({ key, scopes: ["functions"], values: [{ context: "production", value }] }));
}

test("empty provider inventory catches the incident despite successful TOML build", () => {
  const result = validateProductionRuntime([]);
  expect(result.configured).toBe(false);
  expect(result.issues).toContainEqual({ key: "MATBA3TY_STAGING_GATE", code: "missing" });
  expect(result.issues).toContainEqual({ key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "missing" });
});

test("configured runtime alone never certifies backend isolation or release", () => {
  expect(validateProductionRuntime(inventory())).toEqual({
    configured: true, issues: [], isolationVerified: false, releaseReady: false,
  });
});

test("production inventory rejects the protected preview project", () => {
  expect(validateProductionRuntime(inventory({ PRELAUNCH_PROJECT_REF: "hqaifsdftuchvtqsjyzf" })).issues)
    .toContainEqual({ key: "PRELAUNCH_PROJECT_REF", code: "invalid-value" });
});

test.each([
  "NEXT_PUBLIC_MATBA3TY_PRELAUNCH", "NEXT_PUBLIC_MATBA3TY_STAGING", "MATBA3TY_STAGING_GATE",
  "SITE_URL", "PRELAUNCH_PROJECT_REF", "PRELAUNCH_SERVICE_ROLE_KEY",
])("required production value %s must not apply to all deploy contexts", key => {
  const records = inventory();
  const record = records.find(item => item.key === key)!;
  record.values[0].context = "all";
  const result = validateProductionRuntime(records);
  expect(result.configured).toBe(false);
  expect(result.issues).toContainEqual({ key, code: "production-context-required" });
  expect(result.releaseReady).toBe(false);
});

test.each([{ scopes: ["builds"] }, { scopes: ["builds", "functions"] }, { scopes: ["functions", "runtime"] }])(
  "production server credential rejects excessive scopes $scopes", ({ scopes }) => {
    const records = inventory();
    records.find(item => item.key === "PRELAUNCH_SERVICE_ROLE_KEY")!.scopes = scopes;
    const before = JSON.stringify(records);
    const result = validateProductionRuntime(records);
    expect(result.configured).toBe(false);
    expect(result.issues).toContainEqual({ key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "functions-only-required" });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(JSON.stringify(records)).toBe(before);
  },
);

test("production credential cannot also be configured for a preview", () => {
  const records = inventory();
  records[5].values.push({ context: "deploy-preview", value: secret });
  expect(validateProductionRuntime(records).issues).toContainEqual({
    key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "production-only-credential",
  });
  expect(validateProductionRuntime([], records).configured).toBe(false);
});

test("masked secret inventory stays unverified while excessive scope and preview context are reported", () => {
  const records = inventory();
  const credential = records[5] as typeof records[5] & { is_secret: boolean };
  credential.is_secret = true;
  credential.scopes = ["builds", "functions", "runtime"];
  credential.values = [
    { context: "production", value: "********" },
    { context: "deploy-preview", value: "********" },
  ];
  const result = validateProductionRuntime(records);
  expect(result.configured).toBe(false);
  expect(result.issues).toEqual(expect.arrayContaining([
    { key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "unreadable-value" },
    { key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "functions-only-required" },
    { key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "production-only-credential" },
  ]));
  expect(JSON.stringify(result)).not.toContain("********");
  expect(result.releaseReady).toBe(false);
});

test("a site production value cannot hide masked account credentials in previews or builds", () => {
  const shared = inventory();
  const credential = shared[5] as typeof shared[5] & { is_secret: boolean };
  credential.is_secret = true;
  credential.scopes = ["builds", "functions"];
  credential.values = [{ context: "deploy-preview", value: "********" }];
  const before = JSON.stringify(shared);
  const result = validateProductionRuntime(inventory(), shared);
  expect(result.configured).toBe(false);
  expect(result.issues).toEqual(expect.arrayContaining([
    { key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "functions-only-required" },
    { key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "production-only-credential" },
  ]));
  expect(JSON.stringify(shared)).toBe(before);
  expect(JSON.stringify(result)).not.toContain("********");
  expect(JSON.stringify(result)).not.toContain(secret);
});

test.each(["builds", "runtime"])("%s scope cannot supply Functions", scope => {
  const records = inventory().map(item => ({ ...item, scopes: [scope] }));
  expect(validateProductionRuntime(records).issues).toContainEqual({ key: "SITE_URL", code: "missing-functions-scope" });
});

test("uncertain context overlaps fail instead of guessing precedence", () => {
  const records = inventory().map(item => ({ ...item, values: [
    { context: "all", value: "fictional-invalid" }, ...item.values,
  ] }));
  expect(validateProductionRuntime(records).configured).toBe(false);
  const branch = inventory();
  branch[0].values.push({ context: "branch", value: "false", context_parameter: "main" } as typeof branch[0]["values"][0]);
  expect(validateProductionRuntime(branch).issues).toContainEqual({ key: branch[0].key, code: "ambiguous-context" });
  const keys = inventory();
  keys[5].values = [{ context: "all", value: secret }, { context: "production", value: "" }];
  expect(validateProductionRuntime(keys).configured).toBe(false);
});

test("duplicate winners and missing contexts fail closed", () => {
  const records = inventory();
  records[5].values.push({ ...records[5].values[0] });
  expect(validateProductionRuntime(records).issues).toContainEqual({ key: "PRELAUNCH_SERVICE_ROLE_KEY", code: "ambiguous-context" });
  expect(validateProductionRuntime(inventory().map(item => ({ ...item,
    values: item.values.map(value => ({ ...value, context: "deploy-preview" })),
  }))).configured).toBe(false);
});

test.each(["STAGING_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE_KEY", "OWNER_SETUP_TOKEN", "MATBA3TY_DEMO"])(
  "effective %s conflicts without disclosing values", key => {
    const records = inventory({ [key]: "fictional-private-canary" });
    const before = JSON.stringify(records);
    const result = validateProductionRuntime(records);
    expect(result.issues).toContainEqual({ key, code: "forbidden" });
    expect(JSON.stringify(result)).not.toContain("fictional-private-canary");
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(JSON.stringify(records)).toBe(before);
  },
);

test("preview-only settings do not contaminate production and payment stays off", () => {
  const records = inventory({ STAGING_SERVICE_ROLE_KEY: secret });
  records[6].values[0].context = "deploy-preview";
  expect(validateProductionRuntime(records).configured).toBe(true);
  expect(validateProductionRuntime(inventory({ PAYMOB_VERIFIED: "true" })).configured).toBe(false);
  expect(validateProductionRuntime(inventory({ MATBA3TY_DEMO: "false" })).configured).toBe(false);
});

test("malformed or redacted inventories cannot be mistaken for configured", () => {
  expect(validateProductionRuntime(null).configured).toBe(false);
  expect(validateProductionRuntime(inventory(), null).configured).toBe(false);
  expect(validateProductionRuntime(inventory().map(item => ({ ...item, scopes: "not-functions" }))).configured).toBe(false);
  const records = inventory();
  records[5].values[0].value = null as unknown as string;
  expect(validateProductionRuntime(records).configured).toBe(false);
});

test("shared Functions settings are included, with site precedence for the applicable scope and context", () => {
  const shared = inventory({ MATBA3TY_DEMO: "false" });
  expect(validateProductionRuntime(inventory(), shared).issues).toContainEqual({ key: "MATBA3TY_DEMO", code: "forbidden" });
  expect(validateProductionRuntime(inventory({ MATBA3TY_DEMO: "" }), shared).configured).toBe(true);
  const builds = inventory({ MATBA3TY_DEMO: "" })
    .filter(item => item.key !== "PRELAUNCH_SERVICE_ROLE_KEY")
    .map(item => ({ ...item, scopes: ["builds"] }));
  expect(validateProductionRuntime(builds, shared).configured).toBe(false);
  expect(validateProductionRuntime(builds, inventory()).configured).toBe(true);
  const previewOnly = inventory({ MATBA3TY_DEMO: "" });
  previewOnly[6].values[0].context = "deploy-preview";
  expect(validateProductionRuntime(previewOnly, shared).configured).toBe(false);
  const emptySpecific = inventory({ PRELAUNCH_SERVICE_ROLE_KEY: "" });
  expect(validateProductionRuntime(emptySpecific, inventory()).configured).toBe(false);
});
