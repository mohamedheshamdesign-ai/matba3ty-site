import { describe, expect, it } from "vitest";
import { validateFile } from "../src/lib/uploads";
import { authorize, digest, sameHash } from "../src/lib/security";
import { configSchema } from "../src/lib/schema";
import { demoConfig } from "../src/lib/seed";

describe("validation and permissions", () => {
  it("rejects disguised and interactive files", () => {
    expect(() => validateFile("design.pdf", Buffer.from("not a pdf file"), "design")).toThrow();
    expect(() => validateFile("design.pdf", Buffer.from("%PDF-1.7 /JavaScript(alert)"), "design")).toThrow();
    expect(validateFile("design.ai", Buffer.from("%PDF-1.7 fake design"), "design")).toBe("application/postscript");
    expect(() => validateFile("receipt.psd", Buffer.from("8BPSfake file"), "receipt")).toThrow();
  });
  it("enforces role and per-person permissions", () => {
    const person = { id: "00000000-0000-4000-8000-000000000002", name: "Fake sales", role: "sales" as const, active: true, permissions: [] };
    expect(authorize(person, "orders")).toBe(true);
    expect(() => authorize(person, "finance")).toThrow();
    expect(() => authorize(person, "staff")).toThrow();
    expect(authorize({ ...person, permissions: ["finance"] }, "finance")).toBe(true);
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
