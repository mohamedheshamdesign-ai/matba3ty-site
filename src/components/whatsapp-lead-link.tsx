"use client";
import type { ReactNode } from "react";
import { recordWhatsAppClick, type WhatsAppLeadClick } from "@/lib/record-whatsapp";
import { storedAttributionRef, withAttributionRef } from "@/lib/attribution";

/** WhatsApp link that records the click in the dashboard first (best
 * effort; wa.me always opens). The campaign source is added to the message
 * at click time, because it lives in the browser and reading it while
 * rendering would make server and browser HTML disagree. */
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
  onClick?: () => void;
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
        const source = storedAttributionRef();
        const [address, text] = href.split("?text=");
        if (source && text)
          event.currentTarget.href =
            `${address}?text=${encodeURIComponent(withAttributionRef(decodeURIComponent(text), source))}`;
        recordWhatsAppClick(typeof lead === "function" ? lead() : lead);
        onClick?.();
      }}
    >
      {children}
    </a>
  );
}
