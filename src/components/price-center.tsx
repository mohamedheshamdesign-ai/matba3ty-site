"use client";
import type { ShopConfig } from "@/lib/schema";
import { priceApprovalSummary } from "@/lib/price-approval";
import { egp } from "@/lib/client";

/** Owner's view of what customers see as prices: which active products show
 * a price (fixed table or automatic calculation), which are quote-only,
 * which still lack a price, and whether the store's prices are approved
 * (otherwise every price says «مبدئي»). Approval stays locked — here and
 * on the server — while a visible detailed product has no price. */
export function PriceCenter({ config, openProducts, openSettings }: {
  config: ShopConfig;
  openProducts: () => void;
  openSettings: () => void;
}) {
  const { priced, quote, missing, blocked } = priceApprovalSummary(config);
  const automatic = priced.filter((item) => item.automatic).length;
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
      {automatic > 0 && (
        <p className="price-center-auto">
          منهم {automatic} منتج سعره بيتحسب أوتوماتيك من اختيارات العميل،
          ومتحسب هنا بسعره الحقيقي الظاهر للعميل.
        </p>
      )}
      {missing.length > 0 && (
        <>
          <h3>منتجات محتاجة سعر قبل الاعتماد</h3>
          <ul>
            {missing.map(({ product, reason }) => (
              <li key={product.id}><span>{product.name}</span><small>{reason}</small></li>
            ))}
          </ul>
          <p>الاعتماد مقفول لحد ما كل منتج ظاهر بسعر يبقى له سعر فعلي — هنا وفي الإعدادات.</p>
        </>
      )}
      {priced.length > 0 && (
        <details>
          <summary>راجع أسعار البداية الظاهرة ({priced.length})</summary>
          <ul>
            {[...priced].sort((a, b) => a.price - b.price).map(({ product, price, automatic: isAuto }) => (
              <li key={product.id}>
                <span>{product.name}{isAuto ? " (أوتوماتيك)" : ""}</span>
                <bdi>يبدأ من {egp(price)}</bdi>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="row">
        <button type="button" className="button secondary" onClick={openProducts}>عدّل أسعار المنتجات</button>
        {!verified && (
          <button type="button" className="button" onClick={openSettings} disabled={blocked}
            title={blocked ? "كمّل أسعار المنتجات الناقصة الأول" : undefined}>
            اعتمد الأسعار من الإعدادات
          </button>
        )}
      </div>
    </section>
  );
}
