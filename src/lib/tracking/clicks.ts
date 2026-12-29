import { z } from "zod";

// The number an ad adds to the address when someone presses it. It is what
// lets a platform match a WhatsApp sale to its ad. Kept only after the
// visitor agrees, for the days the owner chose, and never written in the
// WhatsApp message.
export const clickNames = ["fbclid", "gclid", "gbraid", "wbraid", "ttclid", "ScCid"] as const;
export type ClickName = (typeof clickNames)[number];
const shape = z.string().regex(/^[A-Za-z0-9_\-.]{8,500}$/);
export const clicksSchema = z.object({
  ...(Object.fromEntries(clickNames.map((name) => [name, shape.optional()])) as Record<ClickName, z.ZodOptional<typeof shape>>),
  /** When the ad was pressed, in milliseconds. */
  at: z.number().int().positive().optional(),
});
export type Clicks = z.infer<typeof clicksSchema>;

export function clicksFrom(search: string, now = Date.now()): Clicks | null {
  const query = new URLSearchParams(search);
  const found: Clicks = {};
  for (const name of clickNames) {
    const value = shape.safeParse(query.get(name));
    if (value.success) found[name] = value.data;
  }
  return Object.keys(found).length ? { ...found, at: now } : null;
}

const key = "mt_clicks";
export function storedClicks(keepDays: number, now = Date.now()): Clicks | null {
  try {
    const known = clicksSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"));
    if (known.success && known.data.at && now - known.data.at < keepDays * 86_400_000) return known.data;
    localStorage.removeItem(key);
  } catch { /* storage may be closed */ }
  return null;
}
export function keepClicks(clicks: Clicks) {
  try { localStorage.setItem(key, JSON.stringify(clicks)); } catch { /* best effort */ }
}
export function forgetClicks() {
  try { localStorage.removeItem(key); } catch { /* best effort */ }
}
