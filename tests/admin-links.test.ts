import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { adminPath, readAdminPath } from "../src/lib/admin-links";

const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? files(join(folder, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(folder, entry.name)] : []);

describe("addresses of the dashboard", () => {
  it("names a section or one record, and reads the same place back", () => {
    for (const place of [
      { tab: "overview" }, { tab: "leads" }, { tab: "leads", record: "WA-7K2M" }, { tab: "orders", record: "MT-1A2B3C" },
      { tab: "quotations", record: "Q-660F0C25D2CF" }, { tab: "products", record: "business-cards" }, { tab: "setup" }, { tab: "shipping" },
    ] as const) expect(readAdminPath(adminPath(place))).toEqual(place);
    expect(adminPath({ tab: "overview" })).toBe("/admin");
    expect(adminPath({ tab: "orders", record: "MT-1A2B3C" })).toBe("/admin/orders/MT-1A2B3C");
  });

  it("never puts a customer's phone, name or free text in an address", () => {
    expect(adminPath({ tab: "customers", record: "01000000000" })).toBe("/admin/customers");
    expect(adminPath({ tab: "orders", record: "اسم العميل" })).toBe("/admin/orders");
    expect(adminPath({ tab: "orders", record: "../../setup" })).toBe("/admin/orders");
  });

  it("does not know an address the dashboard never makes", () => {
    for (const path of ["/admin/nothing", "/admin/setup", "/admin/orders/a/b", "/admin/customers/01000000000", "/", "/admin/orders/%2e%2e", "/admin/__proto__", "/admin/constructor"])
      expect(readAdminPath(path)).toBeUndefined();
  });
});

describe("questions before a risky step", () => {
  it("are asked by the dashboard's own dialog, never by the browser's box", () => {
    const found = files("src").filter((file) => /window\.confirm\(|(?<![.\w])confirm\(/.test(readFileSync(file, "utf8")));
    expect(found).toEqual([]);
  });
});
