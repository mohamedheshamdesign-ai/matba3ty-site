"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { countPage } from "@/lib/count-visit";
import { captureAttribution, clearLegacyAttribution, isPublicAnalyticsPathname } from "@/lib/attribution";
import type { PublicTracking } from "@/lib/tracking/settings";
import {
  answerConsent, askAgain, canAskAgain, cleanSearch, closeQuestion, noticeLanding, onTracking, question, startTracking, track,
} from "@/lib/tracking/track";

// The one place that opens measuring. The numbers come from the dashboard
// after the page is ready, so the page itself is the same with or without
// them, and nothing from outside loads before the visitor says yes.

let asked = false;
function whenIdle(work: () => void) {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(work, { timeout: 3000 });
  else window.setTimeout(work, 400);
}
function openSettings() {
  if (asked) return;
  asked = true;
  const start = () => whenIdle(() => {
    fetch("/api/v1/tracking-settings").then((reply) => reply.ok ? reply.json() as Promise<PublicTracking> : null)
      .then((settings) => { if (settings) startTracking(settings); }).catch(() => undefined);
  });
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

/** The strict pages (an order's page, the dashboard) and the measured ones each
 * keep their own page policy, and moving inside the app keeps the old one. So
 * a link from one kind to the other opens as a new page, whoever wrote it. A
 * search for a phone number counts as a strict page: Google's own script reads
 * the address again when the visitor goes back to it. */
const measured = (place: Pick<Location, "pathname" | "search">) => isPublicAnalyticsPathname(place.pathname) && cleanSearch(place.search);
function crossOver(event: MouseEvent) {
  if (event.defaultPrevented || event.button || !(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>("a[href]");
  if (!link || link.target || link.origin !== location.origin || location.pathname.startsWith("/admin")) return;
  if (measured(link) !== measured(location)) event.stopPropagation();
}

const nothing = () => null;
export function Analytics({ enabled = true }: { enabled?: boolean }) {
  const pathname = usePathname();
  const open = enabled && isPublicAnalyticsPathname(pathname);
  const text = useSyncExternalStore(onTracking, question, nothing);
  const seen = useRef(""), bar = useRef<HTMLElement>(null), back = useRef<Element | null>(null);
  useEffect(() => {
    window.addEventListener("click", crossOver, true);
    return () => window.removeEventListener("click", crossOver, true);
  }, []);
  // Opened again from the footer, the question takes the keyboard with it and
  // gives it back. On its first showing it takes nothing.
  useEffect(() => {
    if (!text || !document.activeElement?.classList.contains("footer-choice")) return;
    back.current = document.activeElement;
    bar.current?.querySelector("button")?.focus();
  }, [text]);
  useEffect(() => {
    clearLegacyAttribution();
    if (!open) return;
    captureAttribution();
    if (seen.current === pathname) return;
    seen.current = pathname;
    whenIdle(() => countPage(pathname));
    noticeLanding(window.location.search);
    track("page_view");
    openSettings();
  }, [open, pathname]);
  if (!open || !text) return null;
  const en = pathname === "/en" || pathname.startsWith("/en/");
  const say = (answer: "yes" | "no") => {
    closeQuestion();
    answerConsent(answer);
    if (back.current instanceof HTMLElement) back.current.focus({ preventScroll: true });
    back.current = null;
  };
  return (
    <section ref={bar} className="consent-bar" aria-label={en ? "Cookies" : "الكوكيز"}>
      <div className="consent-words">
        <strong>{en ? "Your cookies, your choice" : "الكوكيز اختيارك"}</strong>
        <p role="status">{en ? "We use cookies to measure visits and see which ads work. You can change your mind at any time." : text}{" "}
          <Link className="text-link" href="/policies#privacy">{en ? "Details (Arabic)" : "التفاصيل"}</Link></p>
      </div>
      <div className="consent-answers">
        <button type="button" className="button" onClick={() => say("yes")}>{en ? "Accept all" : "قبول الكل"}</button>
        <button type="button" className="button secondary" onClick={() => say("no")}>{en ? "Reject all" : "رفض الكل"}</button>
      </div>
    </section>
  );
}

const no = () => false;
/** Opens the same question again from the footer. */
export function ConsentLink({ en = false }: { en?: boolean }) {
  const show = useSyncExternalStore(onTracking, canAskAgain, no);
  return show ? <button type="button" className="footer-choice" onClick={askAgain}>{en ? "Cookie choices" : "اختيارات الكوكيز"}</button> : null;
}
