import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { readState } from "@/lib/storage";
import { publicCatalog } from "@/lib/pricing";
import { ProductBuilder } from "@/components/store";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = (await readState()).config.products.find(
    (item) => item.slug === slug && item.active,
  );
  return {
    title: product?.name || "المنتج مش موجود",
    description: product?.description,
  };
}
export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const catalog = publicCatalog((await readState()).config);
  const product = catalog.products.find((item) => item.slug === slug);
  if (!product) notFound();
  return <ProductBuilder catalog={catalog} product={product} />;
}
