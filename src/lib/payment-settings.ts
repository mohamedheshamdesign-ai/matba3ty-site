import "server-only";
import { z } from "zod";
import { isDemo } from "./storage";
import { isStaging } from "./staging";
import { isPrelaunch } from "./prelaunch";
import { HttpError } from "./security";
import { validHostedMode } from "./deployment-policy";

const settings = z.object({
  PAYMOB_SECRET_KEY: z.string().min(1),
  PAYMOB_PUBLIC_KEY: z.string().min(1),
  PAYMOB_INTEGRATION_ID: z.string().regex(/^[1-9]\d*$/),
  PAYMOB_HMAC_SECRET: z.string().min(1),
  SITE_URL: z.url().startsWith("https://"),
  PAYMOB_VERIFIED: z.literal("true"),
});
export function paymobEnabled() {
  return validHostedMode(isStaging(), isPrelaunch()) &&
    !isStaging() && !isPrelaunch() && !isDemo() && settings.safeParse(process.env).success;
}
export function credentials() {
  if (!paymobEnabled()) throw new HttpError(404, "الدفع الإلكتروني غير متاح.");
  return settings.parse(process.env);
}
