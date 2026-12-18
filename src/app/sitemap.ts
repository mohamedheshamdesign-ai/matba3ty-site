import type { MetadataRoute } from "next";
import { readState } from "@/lib/storage";
import {previewOnly,sitemapEntries} from '@/lib/discoverability';
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!process.env.SITE_URL || previewOnly) return [];
  const base = process.env.SITE_URL;
  const { config } = await readState();
  return sitemapEntries(config, base);
}
