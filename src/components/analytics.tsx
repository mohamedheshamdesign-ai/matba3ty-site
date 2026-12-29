"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { captureAttribution, clearLegacyAttribution, isPublicAnalyticsPathname } from "@/lib/attribution";
import type { PublicTracking } from "@/lib/tracking/settings";
import {
  answerConsent, askAgain, canAskAgain, closeQuestion, noticeLanding, onTracking, question, startTracking, track,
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

const nothing = () => null;
export function Analytics({ enabled = true }: { enabled?: boolean }) {
  const pathname = usePathname();
  const open = enabled && isPublicAnalyticsPathname(pathname);
  const text = useSyncExternalStore(onTracking, question, nothing);
  const seen = useRef("");
  useEffect(() => {
    clearLegacyAttribution();
    if (!open) return;
    captureAttribution();
    if (seen.current === pathname) return;
    seen.current = pathname;
    noticeLanding(window.location.search);
    track("page_view");
    openSettings();
  }, [open, pathname]);
  if (!open || !text) return null;
  const en = pathname === "/en" || pathname.startsWith("/en/");
  const say = (answer: "yes" | "no") => { closeQuestion(); answerConsent(answer); };
  return (
    <section className="consent-bar" aria-label={en ? "Measuring visits" : "قياس الزيارات"}>
      <p>{en ? "We use measuring tools to learn which ads work. Is that all right?" : text}</p>
      <div>
        <button type="button" className="button secondary" onClick={() => say("yes")}>{en ? "Accept" : "موافق"}</button>
        <button type="button" className="button secondary" onClick={() => say("no")}>{en ? "No, thanks" : "لأ شكرًا"}</button>
      </div>
    </section>
  );
}

const no = () => false;
/** Opens the same question again from the footer. */
export function ConsentLink({ en = false }: { en?: boolean }) {
  const show = useSyncExternalStore(onTracking, canAskAgain, no);
  return show ? <button type="button" className="footer-choice" onClick={askAgain}>{en ? "Measuring choices" : "اختيارات القياس"}</button> : null;
}
