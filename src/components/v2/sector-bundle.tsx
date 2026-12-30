"use client";
import Link from "next/link";
import { useState } from "react";
import { ShoppingBag } from "lucide-react";
import type { Bundle } from "@/lib/bundles";
import { egp } from "@/lib/client";
import { track } from "@/lib/tracking/track";
import { CART_LIMIT, updateCart } from "./cart";

/** Three things a new place needs, added to the cart in one press. Every line
 * can still be changed there, and the server prices it again. */
export function SectorBundle({ bundle }: { bundle: Bundle }) {
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const [error, setError] = useState("");
  async function add() {
    setState("busy");
    setError("");
    try {
      await updateCart((current) => {
        if (current.length + bundle.items.length > CART_LIMIT) throw new RangeError();
        return [...current, ...bundle.items.map((item) => ({
          ...item.line, key: crypto.randomUUID(), name: item.name, options: item.options, fileName: "",
          price: String(item.price), packs: 1, priceState: "confirmed" as const,
        }))];
      });
      setState("saved");
      track("add_to_cart", { items: bundle.items.map(({ id, name, categoryId }) => ({ id, name, category: categoryId, quantity: 1 })), value: bundle.total });
    } catch (cause) {
      setState("idle");
      setError(cause instanceof RangeError ? "السلة مليانة. راجع السلة الأول." : "تعذّر حفظ السلة. اسمح بالتخزين في المتصفح وجرّب تاني.");
    }
  }
  return (
    <section className="sector-bundle" aria-labelledby="sector-bundle-title">
      <h2 id="sector-bundle-title">{bundle.name}</h2>
      <ul>
        {bundle.items.map((item) => (
          <li key={item.id}>
            <Link className="text-link" href={`/products/${item.slug}`}>{item.name}</Link>
            <small>{item.line.quantity} قطعة</small>
            <bdi>{egp(item.price)}</bdi>
          </li>
        ))}
      </ul>
      <p className="sector-bundle-total"><strong>المجموع</strong> <bdi>{egp(bundle.total)}</bdi> <small>قبل الشحن، وبنفس سعر كل منتج لوحده.</small></p>
      <button type="button" className="button" aria-disabled={state !== "idle" || undefined} onClick={() => { if (state === "idle") void add(); }}>
        <ShoppingBag size={20} aria-hidden="true" /> {state === "saved" ? "اتضاف إلى السلة" : "أضف إلى السلة"}
      </button>
      {state === "saved" && <p role="status">تقدر تغيّر الكميات والاختيارات من السلة. <Link className="text-link" href="/cart">شوف السلة</Link></p>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
