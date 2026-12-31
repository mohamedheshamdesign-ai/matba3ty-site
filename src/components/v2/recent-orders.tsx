"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { isOfferId } from "@/lib/offers";
import { countUnit } from "@/lib/whatsapp-order";
import { CART_LIMIT, readCart, updateCart } from "./cart";
import { forgetRecent, readRecent, SAME_DESIGN, sameOrderKey, type RecentOrder } from "./recent";

const day = (value: string) =>
  new Intl.DateTimeFormat("ar-EG-u-nu-latn", { day: "numeric", month: "long" }).format(new Date(value));

/** «اطلب تاني»: the last things prepared for WhatsApp on this device. One
 * press puts them in the cart, where the server prices them again, so an old
 * price is never reused. Hidden when there is nothing to repeat. */
export function RecentOrders() {
  const [orders, setOrders] = useState<RecentOrder[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const inCart = usePathname() === "/cart";

  useEffect(() => {
    // What is already in the cart does not need repeating.
    const load = () => {
      const current = sameOrderKey(readCart());
      setOrders(readRecent().filter((order) => sameOrderKey(order.items) !== current));
    };
    const timer = window.setTimeout(load, 0);
    const events = ["recent-change", "cart-change", "storage"];
    events.forEach((name) => window.addEventListener(name, load));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, load));
    };
  }, []);

  async function repeat(order: RecentOrder) {
    setBusy(order.id);
    setError("");
    try {
      await updateCart((current) => {
        if (current.length + order.items.length > CART_LIMIT) throw new RangeError();
        return [...current, ...order.items.map((item) => ({ ...item, key: crypto.randomUUID(), design: SAME_DESIGN }))];
      });
      if (inCart) window.scrollTo({ top: 0 });
      // Shown on the page that follows orders, which has a stricter policy.
      else window.location.assign("/cart"); // eslint-disable-line @next/next/no-location-assign-relative-destination
    } catch (cause) {
      setError(cause instanceof RangeError
        ? `السلة بتشيل ${CART_LIMIT} بند. احذف حاجة منها الأول.`
        : "تعذّر حفظ السلة. اسمح بالتخزين في المتصفح وجرّب تاني.");
    } finally {
      setBusy("");
    }
  }

  if (!orders.length) return null;
  return (
    <section className="panel stack recent-repeat" aria-labelledby="recent-title">
      <div className="recent-repeat-head">
        <h2 id="recent-title">اطلب تاني</h2>
        <button type="button" className="text-link" onClick={forgetRecent}>امسح القايمة</button>
      </div>
      <p className="muted">آخر اختيارات جهّزتها للواتساب من الجهاز ده. السعر بيتحسب من جديد بسعر النهارده.</p>
      <ul>
        {orders.map((order) => {
          const names = order.items.map((item) => item.name).join(" + ");
          const only = order.items.length === 1 ? order.items[0] : null;
          return (
            <li key={order.id}>
              <div>
                <strong>{names}</strong>
                <small className="muted">
                  {!only ? null : isOfferId(only.productId) ? "عرض كامل · " : <><bdi>{only.quantity}</bdi> {countUnit(only.options)} · </>}<bdi>{day(order.at)}</bdi>
                </small>
              </div>
              <button type="button" className="button secondary" disabled={!!busy}
                aria-label={`اطلب ${names} تاني`} onClick={() => void repeat(order)}>
                <RotateCcw size={18} aria-hidden="true" /> اطلبه تاني
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
