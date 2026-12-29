"use client";
import type { ReactNode } from "react";
import { recordWhatsAppClick, type WhatsAppLeadClick } from "@/lib/record-whatsapp";
import { storedAttributionRef, withAttributionRef } from "@/lib/attribution";
import { orderCodeFor, withOrderCode } from "@/lib/order-code";

/** WhatsApp link that records the click in the dashboard first (best
 * effort; wa.me always opens). The order code and the campaign source are
 * added to the message at click time, because they live in the browser and
 * reading them while rendering would make server and browser HTML disagree. */
export function WhatsAppLeadLink({
  href,
  lead,
  className,
  label,
  onClick,
  children,
}: {
  href: string;
  /** A function is read at click time, after the latest choices. */
  lead: WhatsAppLeadClick | (() => WhatsAppLeadClick);
  className?: string;
  /** Accessible name for icon-only links. */
  label?: string;
  /** Told the code written in the message, when there is one. */
  onClick?: (code?: string) => void;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      onClick={(event) => {
        const clicked = typeof lead === "function" ? lead() : lead;
        let code: string | undefined;
        try {
          const source = storedAttributionRef();
          const [address, text] = href.split("?text=");
          if (text) {
            const said = decodeURIComponent(text);
            // An order or quote already has its own number in the message.
            code = clicked.orderRef ? undefined
              : orderCodeFor(JSON.stringify([clicked.origin, clicked.productId, clicked.productName, clicked.choices, clicked.quantity, clicked.lines]));
            const coded = code ? withOrderCode(said, code, document.documentElement.lang === "en") : said;
            event.currentTarget.href = `${address}?text=${encodeURIComponent(source ? withAttributionRef(coded, source) : coded)}`;
          }
        } catch { /* the plain message still opens */ }
        recordWhatsAppClick({ ...clicked, code });
        onClick?.(code);
      }}
    >
      {children}
    </a>
  );
}
