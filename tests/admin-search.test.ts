import { describe, expect, it } from "vitest";
import { searchAdmin, type AdminSearchData } from "../src/lib/admin-search";

const order = (n: number, name: string, phone: string) => ({
  id: `o${n}`, number: `MT-00000000${n}A`, createdAt: `2026-01-0${n}T10:00:00.000Z`, customer: { name, phone }, lines: [{ productName: "كروت شخصية" }],
});
const data: AdminSearchData = {
  orders: [order(1, "عميلة تجريبية", "01012345678"), order(2, "أحمد تجربة", "01099999999")],
  quotations: [{ number: "Q-ABC123ABC123", name: "أحمد تجربة", phone: "01099999999", createdAt: "2026-01-03T10:00:00.000Z", items: [{ title: "علب هدايا" }] }],
  whatsappLeads: [{ id: "l1", code: "W-7K2MP", productName: "استيكر وملصقات", customerName: "" }, { id: "l2", productName: "بانر" }],
  products: [{ id: "business-cards", slug: "business-cards", name: "كروت شخصية", englishName: "Business cards" }],
  sections: [{ tab: "shipping", name: "الشحن", hint: "كل محافظة ورسوم شحنها" }, { tab: "discounts", name: "أكواد الخصم" }],
};
const kinds = (query: string, from = data) => searchAdmin(from, query).map((group) => group.kind);
const first = (query: string) => searchAdmin(data, query)[0].hits[0];

describe("search everything in the dashboard", () => {
  it("finds an order by its number, however it is typed", () => {
    expect(first("mt-000000001a").place).toEqual({ tab: "orders", record: "MT-000000001A" });
  });
  it("finds a request by the code said in the chat", () => {
    for (const typed of ["W-7K2MP", "w7k2mp", "7k2mp"]) expect(first(typed).place).toEqual({ tab: "leads", record: "W-7K2MP" });
  });
  it("finds a customer by phone with Arabic digits, spaces or a country code", () => {
    for (const typed of ["01099999999", "٠١٠٩٩٩٩٩٩٩٩", "010 9999 9999", "+20 109 999 9999"])
      expect(kinds(typed)).toEqual(["طلبات", "عروض أسعار", "عملاء"]);
  });
  it("shows a customer once, and never puts the phone in the link", () => {
    const people = searchAdmin(data, "احمد").find((group) => group.kind === "عملاء")!;
    expect(people.hits).toHaveLength(1);
    expect(people.hits[0].place).toEqual({ tab: "customers" });
  });
  it("finds products in both languages and a setting by what it is for", () => {
    expect(kinds("business")).toContain("منتجات");
    expect(first("محافظه").place).toEqual({ tab: "shipping" });
  });
  it("stays quiet for one letter and counts what it leaves out", () => {
    expect(searchAdmin(data, "ك")).toEqual([]);
    const many = { ...data, orders: Array.from({ length: 9 }, (_, i) => order(i + 1, "عميل كتير", `0100000000${i}`)) };
    expect(searchAdmin(many, "كتير")[0]).toMatchObject({ more: 4, hits: { length: 5 } });
  });
  it("knows only what the account was sent", () => {
    expect(kinds("احمد", { ...data, orders: [], quotations: [], whatsappLeads: [] })).toEqual([]);
  });
});
