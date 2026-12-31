import { z } from "zod";
import Decimal from "decimal.js";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, staff } from "@/lib/security";
import {
  adminState,
  configVersion,
  sections,
  updateSection,
} from "@/lib/admin";
import { revalidateShop } from "@/lib/revalidate-shop";
import { readState } from "@/lib/storage";

export async function GET() {
  return handle(async () => json(await adminState(await staff())));
}
export async function PATCH(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff();
    const input = z
      .object({
        section: z.enum(sections),
        value: z.unknown().optional(),
        /** One product to add or replace, instead of the full list. */
        item: z.looseObject({ id: z.string() }).optional(),
        version: z.string().length(64),
      })
      .refine((sent) => sent.item ? sent.section === "products" : sent.value !== undefined)
      .parse(await body(request, 4 * 1024 * 1024));
    const { item } = input;
    const saved = await updateSection(
      person,
      input.section,
      item
        ? (products: { id: string }[]) => products.some((product) => product.id === item.id)
          ? products.map((product) => product.id === item.id ? item : product)
          : [...products, item]
        : input.value,
      input.version,
    );
    revalidateShop();
    return json(saved);
  });
}
export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const person = await staff("catalog");
    const input = z
      .object({
        percent: z.number().min(-90).max(500),
        version: z.string().length(64),
      })
      .parse(await body(request));
    const state = await readState();
    if (configVersion(state.config) !== input.version)
      throw new HttpError(409, "حدّث البيانات قبل التعديل الجماعي.");
    const papers = state.config.papers.map((paper) => ({
      ...paper,
      pricePerUnit: new Decimal(paper.pricePerUnit)
        .times(new Decimal(1).plus(new Decimal(input.percent).div(100)))
        .toFixed(4),
    }));
    const saved = await updateSection(person, "papers", papers, input.version);
    revalidateShop();
    return json(saved);
  });
}
