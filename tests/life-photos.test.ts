import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lifePhotoOf, lifePhotos } from "@/lib/life-photos";
import { imagePath } from "@/lib/product-image";

describe("the picture of a product in use", () => {
  it("ships every picture with a description and a product", () => {
    for (const photo of Object.values(lifePhotos)) {
      expect(existsSync(`assets/product-images/${photo.file}.webp.b64`), photo.file).toBe(true);
      expect(imagePath(photo.file)).toMatch(/\/shop\/life-[a-z-]+\.webp$/);
      expect(photo.alt.length).toBeGreaterThan(15);
      expect(photo.products.length).toBeGreaterThan(0);
    }
  });
  it("finds the picture of a product, main product first", () => {
    expect(lifePhotoOf("printing-boxes")?.file).toBe("life-orders");
    expect(lifePhotoOf("printing-menus")?.file).toBe("life-cafe");
    expect(lifePhotoOf("rubber-stamps")).toBeUndefined();
  });
});
