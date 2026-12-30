import { isPublicAnalyticsPathname } from "@/lib/attribution";
import { clicksFrom, forgetClicks, keepClicks, storedClicks, type Clicks } from "./clicks";
import { agreedKinds, answerFrom, forgetPlatformCookies, ownVisits, saveAnswer, type Answer } from "./consent";
import { safeTerm, type SentEvent, type TrackData } from "./events";
import { keptEvents, toldOnce } from "./memory";
import { platforms } from "./platforms";
import { loadAs, scriptState } from "./platforms/script";
import { kindOf, kinds, type Kind, type PlatformId, type PublicTracking, type TrackEvent } from "./settings";

// The one way anything in the shop is measured. A component says what
// happened; this file decides whether it may be sent, and to whom. Nothing
// here may ever throw into the shop or slow a button down.

let settings: PublicTracking | null = null;
let started = false;
let waiting: { event: SentEvent; path: string }[] = [];
/** The ad number of this visit, held in memory only until there is a yes. */
let landing: Clicks | null = null;
const listeners = new Set<() => void>();

/** Older phones, and pages without https, have no ready-made one. */
const newId = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (digit) =>
  (Number(digit) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(digit) / 4)))).toString(16));
/** Whether an address says nothing about a person: no phone number in it. */
export const cleanSearch = (search: string) => {
  const searched = new URLSearchParams(search).get("q");
  return !searched || Boolean(safeTerm(searched));
};
/** The page this one was opened from, when it was a page of the shop. */
const cleanReferrer = () => {
  try { const from = new URL(document.referrer); return from.origin !== location.origin || cleanSearch(from.search); } catch { return true; }
};
/** A public page whose address holds no personal detail: the platforms' own
 * scripts read the address and the one before it, so a search for a phone
 * number stays here. */
const openPage = () => isPublicAnalyticsPathname(location.pathname) && cleanSearch(location.search) && cleanReferrer();
/** What still says something true when it is told from a later page. */
const lasting: readonly TrackEvent[] = ["add_to_cart", "begin_checkout", "lead", "contact", "quote_request"];
const agreed = (): readonly Kind[] => settings ? agreedKinds(settings.consent.mode, document.cookie) : [];
const allowed = () => agreed().length > 0;
/** Every platform the shop uses, and the ones this visitor agreed to. */
const linked = () => Object.entries(settings?.platforms ?? {}) as [PlatformId, string[]][];
const active = () => { const may = agreed(); return linked().filter(([id]) => may.includes(kindOf(id))); };

/** The settings arrived. Everything said before now is sent or forgotten. */
export function startTracking(next: PublicTracking) {
  settings = next;
  begin();
  for (const listener of listeners) listener();
}
export function noticeLanding(search: string) {
  landing = clicksFrom(search) ?? landing;
}
function begin() {
  if (!settings) return;
  if (!allowed()) {
    // Without an answer yet, what happened waits for it. A no forgets it.
    if (settings.consent.mode !== "ask" || answerFrom(document.cookie) || ownVisits(document.cookie)) waiting = [];
    return;
  }
  if (landing && agreed().includes("ads")) keepClicks(landing);
  open();
  const ready = waiting;
  waiting = [];
  for (const { event, path } of ready) if (path === location.pathname || lasting.includes(event.name)) deliver(event);
}
/** Puts the platforms' scripts on the page, on the first page that may have
 * them: a visit can begin on one that may not. */
function open() {
  const wanted = active(), may = agreed();
  if (started || !wanted.length || !openPage()) return;
  started = true;
  for (const [id, ids] of wanted) quietly(() => loadAs(id, () => platforms[id].load(ids, may)));
}
function quietly(work: () => void) {
  try { work(); } catch { /* a blocked or broken tracker is not the shop's problem */ }
}

/** Says that something happened. Returns the event's id, which the server
 * uses for its own copy of the same moment. With `once`, the same moment said
 * again in this visit is not told again. */
export function track(name: TrackEvent, data: TrackData = {}, { id, once }: { id?: string; once?: string } = {}): string | undefined {
  try {
    if (typeof window === "undefined" || !openPage()) return;
    const key = once && `${name}:${once}`;
    if (key && toldOnce.read().includes(key)) return;
    const event: SentEvent = { name, id: id || newId(), data: { ...data, term: safeTerm(data.term) } };
    if (name === "search" && !event.data.term) return;
    if (!settings || !allowed()) {
      const undecided = !ownVisits(document.cookie) && (!settings || (settings.consent.mode === "ask" && !answerFrom(document.cookie)));
      if (undecided && waiting.length < 30) {
        waiting.push({ event, path: location.pathname });
        if (key) toldOnce.add(key);
      }
      return event.id;
    }
    open();
    deliver(event);
    if (key) toldOnce.add(key);
    return event.id;
  } catch { return; }
}
function deliver(event: SentEvent) {
  if (!settings || settings.off.includes(event.name) || !openPage()) return;
  for (const [id, ids] of active()) quietly(() => {
    const platform = platforms[id];
    if (event.name === "page_view" && platform.ownPageViews) return;
    const mapped = platform.mapEvent(event, { sendPreliminary: settings!.sendPreliminaryValue, labels: settings!.labels });
    if (mapped) platform.send(event, mapped, ids);
  });
}

function hint(eventId: string | undefined) {
  if (!eventId || !settings || !allowed()) return;
  return { eventId, clicks: (agreed().includes("ads") && storedClicks(settings.consent.keepDays)) || undefined, page: location.origin + location.pathname,
    seen: Object.fromEntries(active().map(([id]) => [id, scriptState(id)])) };
}
/** What the server needs to make its own copy of an event, or nothing when
 * the visitor did not agree. The ad number is kept there beside the request,
 * so its number is remembered here to take it back. */
export function serverHint(eventId: string | undefined) {
  const found = hint(eventId);
  if (found && active().length) keptEvents.add(found.eventId);
  return found;
}
/** The server's copy of a moment that has no request of its own. */
export function tellServer(name: TrackEvent, eventId: string | undefined, detail: { productId?: string; lines?: unknown[]; coupon?: string } = {}) {
  const found = hint(eventId);
  if (!found || !active().length || settings?.off.includes(name)) return;
  keptEvents.add(found.eventId);
  void fetch("/api/v1/tracking-event", {
    method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
    body: JSON.stringify({ name, ...found, ...detail }),
  }).catch(() => undefined);
}

export function answerConsent(answer: Answer) {
  const before = agreed();
  saveAnswer(answer);
  const now = agreed();
  if (!now.includes("ads")) landing = null;
  // A yes taken back, whole or in part: what it left behind goes first.
  if (answer === "no" || before.some((kind) => !now.includes(kind))) {
    const eventIds = keptEvents.read();
    if (eventIds.length) void fetch("/api/v1/tracking-event", {
      method: "DELETE", headers: { "content-type": "application/json" }, keepalive: true, body: JSON.stringify({ eventIds }),
    }).catch(() => undefined);
    forgetClicks();
    keptEvents.forget();
    toldOnce.forget();
    forgetPlatformCookies();
    waiting = [];
  }
  // Scripts already on the page cannot be taken off it or told of a new
  // answer, so it opens clean.
  if (started && before.join() !== now.join()) return location.reload();
  begin();
  for (const listener of listeners) listener();
}
let choosing = false;
/** Opens the cookie settings, from the bar or from the footer. */
export function openChoices() { choosing = true; for (const listener of listeners) listener(); }
export function closeChoices() { choosing = false; for (const listener of listeners) listener(); }
export const choicesOpen = () => choosing;
/** What there is to choose from here, and what this visitor chose so far. */
export const offeredKinds = () => kinds.filter((kind) => linked().some(([id]) => kindOf(id) === kind));
export const chosenKinds = () => offeredKinds().filter((kind) => agreed().includes(kind));

/** The text to ask with, while there is something to ask about. */
export function question(): string | null {
  if (!settings || settings.consent.mode === "off" || !linked().length || ownVisits(document.cookie)) return null;
  return settings.consent.mode === "ask" && !answerFrom(document.cookie) ? settings.consent.text : null;
}
export const canAskAgain = () => Boolean(settings && settings.consent.mode !== "off" && linked().length);
export function onTracking(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

