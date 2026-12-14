import type { MetadataRoute } from "next";

export const dynamic = "force-static";
export function GET() {
  const manifest: MetadataRoute.Manifest = {
    id: "/",
    start_url: "/",
    scope: "/",
    lang: "ar-EG",
    dir: "rtl",
    name: "مطبعتي | Matba3ty",
    short_name: "مطبعتي",
    description: "مطبوعاتك وعروض الأسعار ومتابعة الطلبات",
    display: "standalone",
    background_color: "#fafbfe",
    theme_color: "#172039",
    icons: [
      { src: "/shop/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/shop/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/shop/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "متابعة الطلبات والعروض", url: "/track" },
      { name: "طلب عرض سعر", url: "/quote" },
      { name: "السلة", url: "/cart" },
    ],
  };
  return Response.json(manifest, {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
