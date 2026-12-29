"use client";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { egp } from "@/lib/client";

// Every small movement of the shop lives here. Rules: transform and opacity
// only, nothing blocks a tap, nothing loops for decoration, and all of it is
// off for a visitor who asked their device for less motion.

const LESS = "(prefers-reduced-motion: reduce)";
const wantsLess = () => window.matchMedia(LESS).matches;
/** The visitor asked the browser to save data. */
const savesData = () =>
  Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);

/** True when nothing may move or download by itself. */
export function useCalm() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(LESS);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => wantsLess() || savesData(),
    () => false,
  );
}

const COUNT_MS = 250;
/** A price that counts to its new value. The real price is in the page the
 * whole time, so a screen reader hears the final number once and never the
 * numbers in between. */
export function CountingPrice({ amount, text }: { amount: number | null; text: string }) {
  const last = useRef(amount);
  const real = useRef<HTMLSpanElement>(null);
  const moving = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const from = last.current;
    if (amount === null || from === amount) return;
    last.current = amount;
    const still = real.current, shown = moving.current;
    if (from === null || !still || !shown || wantsLess()) return;
    let frame = 0;
    const start = performance.now();
    const settle = () => {
      cancelAnimationFrame(frame);
      shown.textContent = "";
      still.style.opacity = "";
    };
    const step = (now: number) => {
      const part = Math.min(1, Math.max(0, now - start) / COUNT_MS);
      if (part === 1) return settle();
      // Whole pounds on the way; the exact price is the one that stays.
      shown.textContent = egp(Math.round(from + (amount - from) * part));
      still.style.opacity = "0";
      frame = requestAnimationFrame(step);
    };
    step(start);
    return settle;
  }, [amount]);
  return (
    <span className="counting">
      <span ref={real}>{text}</span>
      <span ref={moving} className="counting-shown" aria-hidden="true" />
    </span>
  );
}

const inView = (box: DOMRect) =>
  box.width > 0 && box.bottom > 0 && box.right > 0 && box.top < window.innerHeight && box.left < window.innerWidth;

/** A small copy of the product picture moves from the pressed button to the
 * cart, then the cart number pulses once. */
export function flyToCart(from: Element) {
  if (wantsLess()) return;
  const cart = [...document.querySelectorAll<HTMLElement>(".bag")].find((item) => inView(item.getBoundingClientRect()));
  if (!cart?.animate) return;
  const pulse = () => cart.querySelector("b")?.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.45)" }, { transform: "scale(1)" }], { duration: 300, easing: "ease-out" });
  const picture = document.querySelector<HTMLImageElement>(".product-photos img");
  if (!picture?.currentSrc) return void pulse();
  const start = from.getBoundingClientRect(), end = cart.getBoundingClientRect();
  const copy = document.createElement("img");
  copy.src = picture.currentSrc;
  copy.alt = "";
  copy.className = "flying-picture";
  copy.setAttribute("aria-hidden", "true");
  copy.style.left = `${start.left + start.width / 2 - 36}px`;
  copy.style.top = `${start.top + start.height / 2 - 27}px`;
  document.body.append(copy);
  const x = end.left + end.width / 2 - (start.left + start.width / 2);
  const y = end.top + end.height / 2 - (start.top + start.height / 2);
  const done = () => { copy.remove(); pulse(); };
  const flight = copy.animate([
    { transform: "none", opacity: 1 },
    { transform: `translate(${x}px, ${y}px) scale(0.3)`, opacity: 0.4 },
  ], { duration: 400, easing: "cubic-bezier(0.4, 0, 0.2, 1)" });
  flight.onfinish = done;
  flight.oncancel = done;
}

/** List items that appear one after the other, once, when the list is first
 * reached. The page is complete without it: only a list still below the
 * screen is held back, so nothing on screen ever blinks. */
export function InTurn({ className, label, children }: { className: string; label?: string; children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const element = list.current;
    if (!element || typeof IntersectionObserver === "undefined" || wantsLess()) return;
    if (element.getBoundingClientRect().top < window.innerHeight) return;
    element.dataset.turn = "wait";
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      element.dataset.turn = "go";
      observer.disconnect();
    }, { threshold: 0.2 });
    observer.observe(element);
    return () => {
      observer.disconnect();
      delete element.dataset.turn;
    };
  }, []);
  return <ol ref={list} className={`${className} in-turn`} aria-label={label}>{children}</ol>;
}

interface NextNotes {
  /** The owner's own words about how soon they answer. */
  replyTime?: string;
}

/** Said right after the order button opened WhatsApp, because the order is
 * not sent until the customer presses send there. */
function WhatNext({ code, replyTime, sendDesign }: { code?: string; sendDesign?: boolean } & NextNotes) {
  const box = useRef<HTMLDivElement>(null);
  // The order bar of a phone sits far from here, so the page moves to it.
  useEffect(() => { box.current?.scrollIntoView({ block: "nearest", behavior: wantsLess() ? "auto" : "smooth" }); }, []);
  const steps = [
    <Fragment key="send"><strong>ابعت الرسالة</strong> اللي اتفتحت في واتساب. طلبك بيوصلنا لما تبعتها.</Fragment>,
    ...(sendDesign ? [<Fragment key="design"><strong>ابعت ملف التصميم</strong> بعدها في نفس المحادثة.</Fragment>] : []),
    <Fragment key="agree"><strong>نأكد معاك</strong> السعر النهائي والتصميم وموعد التسليم.{replyTime && <> بنرد عليك {replyTime}.</>}</Fragment>,
    <Fragment key="print"><strong>نبدأ الطباعة</strong> بعد موافقتك.</Fragment>,
  ];
  return (
    <div className="what-next" ref={box}>
      <h3>إيه اللي هيحصل دلوقتي؟</h3>
      <ol>{steps.map((step, index) => <li key={index}><b aria-hidden="true">{index + 1}</b><span>{step}</span></li>)}</ol>
      {code && <p>كود طلبك <bdi dir="ltr">{code}</bdi>، ومكتوب في الرسالة.</p>}
      <p>بعد التأكيد هيبقى لطلبك رقم، وتقدر <Link className="text-link" href="/track">تتابعه من هنا</Link>.</p>
    </div>
  );
}

/** The message carries this code, so the page can show the same one. */
export function useWhatNext(notes: NextNotes = {}) {
  const [sent, setSent] = useState<{ code?: string; press: number; sendDesign?: boolean } | null>(null);
  /** Another choice is another order: the old code no longer fits it. */
  const closed = useCallback(() => setSent(null), []);
  return {
    /** `sendDesign`: the message just opened says the file is coming there. */
    opened: (code?: string, sendDesign?: boolean) => setSent((before) => ({ code, sendDesign, press: (before?.press ?? 0) + 1 })),
    closed,
    /** The order on screen, while it is still the one that was sent. */
    code: sent?.code,
    /** The record behind the code now holds these files, or none. */
    designChanged: (sendDesign: boolean) => setSent((now) => now && { ...now, sendDesign }),
    panel: <div role="status" className="what-next-live">{sent && <WhatNext key={sent.press} code={sent.code} sendDesign={sent.sendDesign} {...notes} />}</div>,
  };
}
