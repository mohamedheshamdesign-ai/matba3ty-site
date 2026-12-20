import { describe, expect, it } from "vitest";
import { validateFile } from "../src/lib/uploads";
import { authorize, digest, sameHash } from "../src/lib/security";
import { configSchema } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";
import { publicCatalog } from "../src/lib/pricing";
import { vi } from "vitest";

describe("validation and permissions", () => {
  it("withholds payment instructions while checkout is paused",()=>{
    vi.stubEnv("MATBA3TY_DEMO","false");
    try {
      const config=structuredClone(demoConfig);
      Object.assign(config.settings,{transferEnabled:true,transferInstructions:"Fake test instructions"});
      expect(publicCatalog(config).settings.transferInstructions).toBe("");
      config.settings.pricesVerified=true;
      expect(publicCatalog(config).settings.transferInstructions).toBe("Fake test instructions");
    } finally {vi.unstubAllEnvs()}
  });
  it("rejects disguised and interactive files", () => {
    expect(() => validateFile("design.pdf", Buffer.from("not a pdf file"), "design")).toThrow();
    expect(() => validateFile("design.pdf", Buffer.from("%PDF-1.7 /JavaScript(alert)"), "design")).toThrow();
    expect(validateFile("design.ai", Buffer.from("%PDF-1.7 fake design"), "design")).toBe("application/postscript");
    expect(() => validateFile("receipt.psd", Buffer.from("8BPSfake file"), "receipt")).toThrow();
  });
  it("enforces role and per-person permissions", () => {
    const person = { id: "00000000-0000-4000-8000-000000000002", name: "Fake sales", role: "sales" as const, active: true, permissions: [] };
    expect(authorize(person, "orders")).toBe(true);
    expect(() => authorize(person, "leads")).toThrow();
    expect(() => authorize(person, "finance")).toThrow();
    expect(() => authorize(person, "staff")).toThrow();
    expect(authorize({ ...person, permissions: ["finance"] }, "finance")).toBe(true);
    expect(authorize({ ...person, permissions: ["orders", "leads"] }, "leads")).toBe(true);
  });
  it("rejects broken shared-resource references", () => {
    const config = structuredClone(demoConfig); config.products[0].paperIds = ["missing"];
    expect(configSchema.safeParse(config).success).toBe(false);
  });
  it("compares digests without accepting mismatches", () => {
    expect(sameHash(digest("fake token"), digest("fake token"))).toBe(true);
    expect(sameHash(digest("fake token"), digest("other token"))).toBe(false);
  });
});
