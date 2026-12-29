import type { PlatformId } from "../settings";
import { ga4, googleAds, gtm } from "./google";
import { meta } from "./meta";
import { clarity, linkedin, microsoft, pinterest, x } from "./others";
import { snapchat } from "./snapchat";
import { tiktok } from "./tiktok";
import type { Platform } from "./types";

export const platforms: Record<PlatformId, Platform> = {
  meta, ga4, google_ads: googleAds, tiktok, snapchat, gtm, clarity, pinterest, linkedin, x, microsoft,
};
