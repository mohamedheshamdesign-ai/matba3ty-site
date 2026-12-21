"use client";
import type { ShopConfig } from "@/lib/schema";
import { startingPriceInfo } from "@/lib/discovery";
import { egp } from "@/lib/client";

type Product = ShopConfig["products"][number];

/** Owner's view of what customers see as prices: which active products show
 * a price, which are quote-only, which still lack a price, and whether the
 * store's prices are approved (otherwise every price says «مبدئي»). */
export function PriceCenter({ config, openProducts, openSettings }: {
  config: ShopConfig;
  openProducts: () => void;
  openSettings: () => void;
}) {
  const active = config.products.filter((p) => p.active);
  const priced: { product: Product; price: number }[] = [];
  const quote: Product[] = [];
  const missing: Product[] = [];
  for (const product of active) {
    if (product.saleMode === "quote") { quote.push(product); continue; }
    const info = startingPriceInfo({ ...product, customerChoices: undefined });
    if (info) priced.push({ product, price: info.price });
    else missing.push(product);
  }
  const verified = Boolean(config.settings.pricesVerified);
  return (
    <section className="panel price-center" aria-labelledby="price-center-title">
      <div className="row between">
        <h2 id="price-center-title">مركز اعتماد الأسعار</h2>
        <span className={verified ? "price-center-status ok" : "price-center-status pending"}>
          {verified ? "الأسعار معتمدة" : "الأسعار لسه مبدئية"}
        </span>
      </div>
      <p>
        {verified
          ? "العملاء بيشوفوا الأسعار كأسعار نهائية. لو غيّرت التسعير راجعه هنا قبل ما يظهر."
          : "كل الأسعار بتظهر للعميل «سعر مبدئي يُأكد على واتساب». راجع المنتجات اللي تحت، وبعدها اعتمد الأسعار من الإعدادات."}
      </p>
      <div className="price-center-stats">
        <div><b>{priced.length}</b><span>منتج سعره ظاهر</span></div>
        <div><b>{quote.length}</b><span>منتج بعرض سعر</span></div>
        <div><b>{missing.length}</b><span>منتج من غير سعر</span></div>
      </div>
      {missing.length > 0 && (
        <>
          <h3>منتجات محتاجة سعر قبل الاعتماد</h3>
          <ul>
            {missing.map((p) => (
              <li key={p.id}><span>{p.name}</span><small>مفيش سعر بداية — العميل هيشوف «اسألنا على واتساب»</small></li>
            ))}
          </ul>
        </>
      )}
      {priced.length > 0 && (
        <details>
          <summary>راجع أسعار البداية الظاهرة ({priced.length})</summary>
          <ul>
            {priced.sort((a, b) => a.price - b.price).map(({ product, price }) => (
              <li key={product.id}><span>{product.name}</span><bdi>يبدأ من {egp(price)}</bdi></li>
            ))}
          </ul>
        </details>
      )}
      <div className="row">
        <button type="button" className="button secondary" onClick={openProducts}>عدّل أسعار المنتجات</button>
        {!verified && (
          <button type="button" className="button" onClick={openSettings} disabled={missing.length > 0}
            title={missing.length > 0 ? "كمّل أسعار المنتجات الناقصة الأول" : undefined}>
            اعتمد الأسعار من الإعدادات
          </button>
        )}
      </div>
    </section>
  );
}
