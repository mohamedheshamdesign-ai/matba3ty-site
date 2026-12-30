"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { countPage } from "@/lib/count-visit";
import { captureAttribution, clearLegacyAttribution, isPublicAnalyticsPathname } from "@/lib/attribution";
import type { Answer } from "@/lib/tracking/consent";
import type { Kind, PublicTracking } from "@/lib/tracking/settings";
import {
  answerConsent, canAskAgain, choicesOpen, chosenKinds, cleanSearch, closeChoices, noticeLanding, offeredKinds, onTracking, openChoices,
  question, startTracking, track,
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

const nothing = () => null, no = () => false;
const words = {
  ar: {
    cookies: "الكوكيز", title: "ساعدنا نحسّن تجربتك", policy: "سياسة الخصوصية", all: "قبول الكل", settings: "إعدادات الكوكيز",
    refuse: "قفل البار والاكتفاء بالكوكيز الضرورية", close: "قفل الإعدادات", save: "حفظ اختياراتي", always: "شغّال دايمًا",
    about: "الضروري شغّال دايمًا، والباقي بموافقتك وتقدر تغيّره في أي وقت. اسمك وعنوانك وملفاتك مش جزء منها. لو قفلت البار بنكمّل بالضروري بس.",
    needed: ["الضروري", "بيفتكر سلتك واختيارك هنا."],
    kinds: {
      visits: ["تحسين الموقع", "بنعرف الناس بتفتح إيه وبتقف فين، فنسهّل الطلب."],
      ads: ["الإعلانات", "بنعرف أنهي إعلان نفعك، وممكن يظهر لك اللي يهمك من إعلاناتنا. مع الطلب بيتبعت رقم موبايلك مشفّر."],
    },
  },
  en: {
    cookies: "Cookies", title: "Help us improve your experience", policy: "Privacy policy (Arabic)", all: "Accept all", settings: "Cookie settings",
    refuse: "Close and keep only the necessary cookies", close: "Close settings", save: "Save my choices", always: "Always on",
    about: "The necessary ones are always on. The rest is up to you, and you can change it at any time. Your name, address and files are not part of it. If you close the bar, only the necessary ones stay.",
    needed: ["Necessary", "Remembers your cart and your choice here."],
    kinds: {
      visits: ["Improving the site", "Shows us what people open and where they get stuck, so ordering gets easier."],
      ads: ["Ads", "Shows us which ad helped you, and may show you the ads that fit you. With an order, your mobile number is sent encrypted."],
    },
  },
} satisfies Record<string, { kinds: Record<Kind, string[]> } & Record<string, unknown>>;
type Words = (typeof words)[keyof typeof words];

/** The settings: one line and one switch for each kind really in use here. */
function Choices({ say, t }: { say: (answer: Answer) => void; t: Words }) {
  const box = useRef<HTMLDialogElement>(null), offered = offeredKinds();
  const [on, setOn] = useState<readonly Kind[]>(chosenKinds);
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  // Closed by hand first, so the browser gives the keyboard back.
  const answer = (value: Answer) => { box.current?.close(); say(value); };
  return (
    <dialog ref={box} className="consent-panel" aria-labelledby="consent-title" onClose={closeChoices}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div>
        <header>
          <Image src="/shop/logo-dark.svg" alt="" width={97} height={40} />
          <h2 id="consent-title">{t.settings}</h2>
          <button type="button" className="consent-close" aria-label={t.close} onClick={() => box.current?.close()}><X aria-hidden /></button>
        </header>
        <p>{t.about}</p>
        <ul>
          <li><span><strong>{t.needed[0]}</strong><small>{t.needed[1]}</small></span><em>{t.always}</em></li>
          {offered.map((kind) => <li key={kind}><label>
            <span><strong>{t.kinds[kind][0]}</strong><small>{t.kinds[kind][1]}</small></span>
            <input type="checkbox" role="switch" checked={on.includes(kind)}
              onChange={(event) => setOn(event.target.checked ? [...on, kind] : on.filter((item) => item !== kind))} />
          </label></li>)}
        </ul>
        <footer>
          <button type="button" className="button" onClick={() => answer("yes")}>{t.all}</button>
          <button type="button" className="button secondary" onClick={() => answer(on.length > 1 ? "yes" : on[0] ?? "no")}>{t.save}</button>
        </footer>
      </div>
    </dialog>
  );
}

export function Analytics({ enabled = true }: { enabled?: boolean }) {
  const pathname = usePathname();
  const open = enabled && isPublicAnalyticsPathname(pathname);
  const text = useSyncExternalStore(onTracking, question, nothing);
  const choosing = useSyncExternalStore(onTracking, choicesOpen, no);
  const seen = useRef("");
  useEffect(() => {
    window.addEventListener("click", crossOver, true);
    return () => window.removeEventListener("click", crossOver, true);
  }, []);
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
  if (!open || (!text && !choosing)) return null;
  const en = pathname === "/en" || pathname.startsWith("/en/"), t = en ? words.en : words.ar;
  return <>
    {text && <section className="consent-bar" aria-label={t.cookies}>
      <div className="consent-words">
        <Image src="/shop/logo-dark.svg" alt="" width={114} height={47} />
        <div>
          <strong>{t.title}</strong>
          <p role="status">{en ? "Accept cookies so we can improve the site, make each order easier, and see whether our ads work. Your name, address and files are not part of it." : text}{" "}
            <Link className="text-link" href="/policies#privacy">{t.policy}</Link></p>
        </div>
      </div>
      <div className="consent-answers">
        <button type="button" className="button" onClick={() => answerConsent("yes")}>{t.all}</button>
        <button type="button" className="text-link" onClick={openChoices}>{t.settings}</button>
      </div>
      <button type="button" className="consent-close" aria-label={t.refuse} title={t.refuse} onClick={() => answerConsent("no")}><X aria-hidden /></button>
    </section>}
    {choosing && <Choices say={answerConsent} t={t} />}
  </>;
}

/** Opens the cookie settings again from the footer. */
export function ConsentLink({ en = false }: { en?: boolean }) {
  const show = useSyncExternalStore(onTracking, canAskAgain, no);
  return show ? <button type="button" className="footer-choice" onClick={openChoices}>{(en ? words.en : words.ar).settings}</button> : null;
}
