// Behaviour behind the December 2026 redesign: small rules that a restyle
// must never change.
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../src/lib/storage";
import type { Staff } from "../src/lib/schema";

const fixture = vi.hoisted(() => ({ state: {} as State }));
vi.mock("../src/lib/storage", async (load) => ({
  ...await load<typeof import("../src/lib/storage")>(),
  isDemo: () => true,
  readState: async () => structuredClone(fixture.state),
  mutate: async (operation: (state: State) => unknown) => {
    const next = structuredClone(fixture.state);
    const result = operation(next);
    fixture.state = next;
    return result;
  },
}));

import { createStaff, resetStaffPassword, temporaryPasswordPolicy } from "../src/lib/staff-access";
import { saveStaff } from "../src/lib/admin";
import { homeCopy, LEAD, SLOGAN } from "../src/lib/home-copy";
import { fixPackName } from "../src/lib/display-text";
import { productGallery } from "../src/lib/product-image";
import studioPhotos from "../src/lib/studio-photos.json";
import { findItems } from "../src/components/search-add";
import { mergeOverride, shiftPrice, startAssignment } from "../src/components/product-choice-tables";
import { cairoDay, endOfDay } from "../src/components/resource-editor";
import { waLink } from "../src/components/lead-list";
import { choicePicture } from "../src/components/v2/choice-art";

const account = (role: Staff["role"], permissions: Staff["permissions"] = [], active = true): Staff =>
  ({ id: randomUUID(), name: "حساب تجريبي", username: `user-${randomUUID().slice(0, 6)}`, role, permissions, active });
const fresh = { name: "موظف تجريبي", username: "new-person", email: "new@example.invalid", password: "fictional-pass-1", role: "sales", permissions: ["orders"] };

describe("accounts", () => {
  let owner: Staff;
  beforeEach(() => {
    owner = account("owner");
    fixture.state = { staff: [owner], audit: [], authChanges: [] } as unknown as State;
  });

  it("only the super admin adds accounts, with exactly the chosen access", async () => {
    await createStaff(owner, fresh);
    const saved = fixture.state.staff.find((item) => item.username === "new-person")!;
    expect(saved).toMatchObject({ role: "sales", permissions: ["orders"], active: true });
    expect(fixture.state.audit.at(-1)).toMatchObject({ action: "staff.created" });
    const helper = account("sales", ["staff"]);
    fixture.state.staff.push(helper);
    await expect(createStaff(helper, { ...fresh, username: "another" })).rejects.toMatchObject({ status: 403 });
    await expect(resetStaffPassword(helper, { id: saved.id, password: "fictional-pass-2" })).rejects.toMatchObject({ status: 403 });
  });

  it("refuses a used name, an empty access list and a short password", async () => {
    await expect(createStaff(owner, { ...fresh, username: owner.username })).rejects.toMatchObject({ status: 409 });
    await expect(createStaff(owner, { ...fresh, permissions: [] })).rejects.toThrow();
    await expect(createStaff(owner, { ...fresh, password: "short" })).rejects.toThrow();
    expect(fixture.state.staff).toHaveLength(1);
  });

  it("a temporary password must be changed and ends old sessions", () => {
    const [first, second] = [temporaryPasswordPolicy(), temporaryPasswordPolicy()];
    expect(first.must_change_password).toBe(true);
    expect(first.credential_version).not.toBe(second.credential_version);
  });

  it("a trusted helper cannot widen access or touch an owner", async () => {
    const helper = account("sales", ["staff"]), other = account("sales", ["orders"]);
    fixture.state.staff.push(helper, other);
    await expect(saveStaff(helper, { ...other, permissions: ["orders", "finance"] })).rejects.toMatchObject({ status: 403 });
    await expect(saveStaff(helper, { ...owner, active: false })).rejects.toMatchObject({ status: 403 });
    await expect(saveStaff(owner, { ...owner, active: false })).rejects.toMatchObject({ status: 400 });
    await saveStaff(helper, { ...other, active: false });
    expect(fixture.state.staff.find((item) => item.id === other.id)!.active).toBe(false);
  });
});

describe("product page helpers", () => {
  const group = { id: "paper", name: "الورق", active: true, values: [{ id: "a", label: "80 جرام" }, { id: "b", label: "100 جرام" }] } as never;

  it("a list added from the library starts with every option off", () => {
    expect(startAssignment(group)).toEqual({ groupId: "paper", valueOverrides: [{ valueId: "a", enabled: false }, { valueId: "b", enabled: false }] });
  });

  it("stores only what differs from the library", () => {
    const library = { id: "a", label: "80 جرام", hint: "", priceDelta: "0" };
    expect(mergeOverride({ valueId: "a", enabled: false }, library, { enabled: true })).toBeNull();
    expect(mergeOverride(undefined, library, { priceDelta: "15" })).toEqual({ valueId: "a", enabled: true, priceDelta: "15" });
    expect(mergeOverride({ valueId: "a", enabled: true, priceDelta: "15" }, library, { priceDelta: "0" })).toBeNull();
  });

  it("moves prices by a percentage without inventing one", () => {
    expect(shiftPrice("200", 10)).toBe("220");
    expect(shiftPrice("1.5", 10)).toBe("1.65");
    expect(shiftPrice("", 10)).toBe("");
    expect(shiftPrice("0", 10)).toBe("0");
    expect(Number(shiftPrice("0.01", -90))).toBeGreaterThan(0);
  });

  it("search accepts Arabic digits, loose spelling and any word order", () => {
    const items = [{ id: "a", label: "ورق طبع 80 جرام" }, { id: "b", label: "كوشيه 300 جرام" }];
    expect(findItems(items, "٨٠ ورق").map((item) => item.id)).toEqual(["a"]);
    expect(findItems(items, "كوشية").map((item) => item.id)).toEqual(["b"]);
    expect(findItems(items, "")).toHaveLength(2);
  });

  it("a discount works until the end of its last day in Cairo, summer and winter", () => {
    for (const day of ["2026-07-15", "2026-12-28"]) {
      const end = new Date(endOfDay(day));
      expect(cairoDay(end)).toBe(day);
      expect(cairoDay(new Date(end.getTime() + 1000))).not.toBe(day);
    }
  });
});

describe("what the customer reads and sees", () => {
  it("keeps the owner's own home text and replaces only the seeded words", () => {
    expect(homeCopy("", "")).toEqual({ headline: SLOGAN, lead: LEAD });
    expect(homeCopy("اطبع كل حاجة من مكان واحد").headline).toBe(SLOGAN);
    // The slogan before 30 December 2026: a stored copy of it follows the new one.
    expect(homeCopy(" أسرع طباعة بدون تعقيد ").headline).toBe("الطباعة من غير تعقيد");
    expect(homeCopy("أسرع طباعة في طنطا").headline).toBe("أسرع طباعة في طنطا");
    expect(homeCopy("كلام المالك", "وصف المالك")).toEqual({ headline: "كلام المالك", lead: "وصف المالك" });
  });

  it("never shows the old form placeholder", () => {
    expect(fixPackName("كام x كام user will enter")).toBe("المقاس حسب طلبك");
    expect(fixPackName("100 كارت")).toBe("100 كارت");
  });

  it("replies open WhatsApp only for a usable number", () => {
    expect(waLink("0100 000 0000")).toBe("https://wa.me/201000000000");
    expect(waLink("+20 100 000 0000")).toBe("https://wa.me/201000000000");
    expect(waLink("123")).toBeUndefined();
  });

  it("a choice picture matches the real weight or is not shown", () => {
    expect(choicePicture("paper-choice", { id: "x", label: "ورق 80 جرام" })).toBe("paper-80");
    expect(choicePicture("paper-choice", { id: "x", label: "كوشيه 300 جرام" })).toBe("card-paper-300");
    expect(choicePicture("paper-choice", { id: "x", label: "ورق 400 جرام" })).toBeUndefined();
    expect(choicePicture("quantity", { id: "x", label: "100 قطعة" })).toBeUndefined();
    expect(choicePicture("bag-size", { id: "bag-m", label: "وسط" }, "printing-boxes")).toBe("box-m");
  });

  it("a size picture shows the product that is open, or nothing", () => {
    const medium = { id: "bag-m", label: "وسط" }, wall = { id: "size-2x1", label: "2 × 1 متر" };
    const pictures = ["pizza-boxes", "mailer-boxes", "shipping-boxes", "pillow-gift-boxes", "rigid-gift-boxes", "food-boxes", "printing-boxes", "printing-paper-bags"]
      .map((slug) => choicePicture("bag-size", medium, slug)!);
    expect(new Set(pictures).size).toBe(pictures.length);
    for (const name of pictures) for (const size of ["s", "m", "l"])
      expect(existsSync(new URL(`../assets/choice-images/${name.replace(/m$/, size)}.webp.b64`, import.meta.url)), name).toBe(true);
    expect(choicePicture("bag-size", medium, "jewellery-boxes")).toBeUndefined();
    expect(choicePicture("size-banner", wall, "shop-printing-banners")).toBe("size-2x1");
    for (const slug of ["shop-printing-canvas", "logo-tablecloths", "shop-printing-seethrough", "shop-printing-vinyl", "wall-graphics"])
      expect(choicePicture("size-banner", wall, slug), slug).toBeUndefined();
  });

  it("every studio photo is in the repo and its third view is not called a size guide", () => {
    const names = Object.values(studioPhotos).flat();
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) for (const view of ["main", "detail", "size"])
      expect(existsSync(new URL(`../assets/product-images/${name}-${view}.webp.b64`, import.meta.url)), `${name}-${view}`).toBe(true);
    const gallery = productGallery({ id: "business-cards", name: "كروت شخصية", image: "business-cards-printing-egypt-main",
      gallery: ["business-cards-printing-egypt-detail", "business-cards-printing-egypt-size"] });
    expect(gallery.map((item) => item.label)).toEqual(["الصورة الرئيسية", "تفاصيل قريبة", "من زاوية تانية"]);
  });
});

describe("anyone can follow the shop", () => {
  const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

  it("every product clip named in the code is in the repo with its poster", () => {
    const clips = new Set([...source("lib/product-video.ts").matchAll(/clip: "([^"]+)"/g)].map((match) => match[1]));
    expect(clips.size).toBeGreaterThan(20);
    for (const clip of clips) for (const file of [`${clip}.mp4.b64`, `${clip}-poster.webp.b64`])
      expect(existsSync(new URL(`../assets/product-videos/${file}`, import.meta.url)), file).toBe(true);
  });

  it("the how-to-order link lands on ordering steps before paper advice", () => {
    const guide = source("components/print-guide.tsx");
    expect(guide).toContain("دوس «أكد على واتساب»");
    expect(guide.indexOf("orderSteps.map")).toBeLessThan(guide.indexOf('id={i?\'artwork\':\'choose\'}'));
  });

  it("the interface writes numbers one way", () => {
    for (const file of readdirSync(new URL("../src/components", import.meta.url), { recursive: true }) as string[]) {
      if (!file.endsWith(".tsx")) continue;
      const written = source(`components/${file.replaceAll("\\", "/")}`).split("\n")
        .filter((line) => /[٠-٩]/.test(line) && !/٠-٩|\/\*\*/.test(line));
      expect(written, file).toEqual([]);
    }
  });
});
