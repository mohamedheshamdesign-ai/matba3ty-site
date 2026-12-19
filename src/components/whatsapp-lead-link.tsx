"use client";
import type { ReactNode } from "react";
import { recordWhatsAppClick, type WhatsAppLeadClick } from "@/lib/record-whatsapp";

/** WhatsApp link that records the order click in the dashboard first
 * (best-effort; wa.me always opens). For server-rendered pages. */
export function WhatsAppLeadLink({
  href,
  lead,
  className,
  children,
}: {
  href: string;
  lead: WhatsAppLeadClick;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={() => recordWhatsAppClick(lead)}
    >
      {children}
    </a>
  );
}
