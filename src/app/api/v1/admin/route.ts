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
        value: z.unknown(),
        version: z.string().length(64),
      })
      .parse(await body(request));
    return json(
      await updateSection(person, input.section, input.value, input.version),
    );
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
    return json(await updateSection(person, "papers", papers, input.version));
  });
}
