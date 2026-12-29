import { isPublicAnalyticsPathname } from "@/lib/attribution";
import { clicksFrom, forgetClicks, keepClicks, storedClicks, type Clicks } from "./clicks";
import { answerFrom, mayTrack, ownVisits, saveAnswer, type Answer } from "./consent";
import { safeTerm, type SentEvent, type TrackData } from "./events";
import { platforms } from "./platforms";
import { loadAs, scriptState } from "./platforms/script";
import type { PlatformId, PublicTracking, TrackEvent } from "./settings";

// The one way anything in the shop is measured. A component says what
// happened; this file decides whether it may be sent, and to whom. Nothing
// here may ever throw into the shop or slow a button down.

let settings: PublicTracking | null = null;
let started = false;
let waiting: { event: SentEvent; path: string }[] = [];
/** The ad number of this visit, held in memory only until there is a yes. */
let landing: Clicks | null = null;
const listeners = new Set<() => void>();

const newId = () => crypto.randomUUID();
/** A public page whose address holds no personal detail: the platforms' own
 * scripts read the address, so a search for a phone number stays here. */
const openPage = () => {
  const searched = new URLSearchParams(location.search).get("q");
  return isPublicAnalyticsPathname(location.pathname) && (!searched || Boolean(safeTerm(searched)));
};
const allowed = () => settings !== null && mayTrack(settings.consent.mode, document.cookie);
const active = () => Object.entries(settings?.platforms ?? {}) as [PlatformId, string[]][];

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
  if (landing) keepClicks(landing);
  if (!started && openPage()) {
    started = true;
    for (const [id, ids] of active()) quietly(() => loadAs(id, () => platforms[id].load(ids)));
  }
  const ready = waiting;
  waiting = [];
  for (const { event, path } of ready) if (path === location.pathname || event.name !== "page_view") deliver(event);
}
function quietly(work: () => void) {
  try { work(); } catch { /* a blocked or broken tracker is not the shop's problem */ }
}

/** Says that something happened. Returns the event's id, which the server
 * uses for its own copy of the same moment. */
export function track(name: TrackEvent, data: TrackData = {}, id = newId()): string | undefined {
  try {
    if (typeof window === "undefined" || !openPage()) return;
    const event: SentEvent = { name, id, data: { ...data, term: safeTerm(data.term) } };
    if (name === "search" && !event.data.term) return;
    if (!settings || !allowed()) {
      const open = !settings || (settings.consent.mode === "ask" && !answerFrom(document.cookie) && !ownVisits(document.cookie));
      if (open && waiting.length < 30) waiting.push({ event, path: location.pathname });
      return event.id;
    }
    deliver(event);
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

/** What the server needs to make its own copy of an event, or nothing when
 * the visitor did not agree. */
export function serverHint(eventId: string | undefined) {
  if (!eventId || !settings || !allowed()) return;
  return { eventId, clicks: storedClicks(settings.consent.keepDays) ?? undefined, page: location.origin + location.pathname,
    seen: Object.fromEntries(active().map(([id]) => [id, scriptState(id)])) };
}
/** The server's copy of a moment that has no request of its own. */
export function tellServer(name: TrackEvent, eventId: string | undefined, detail: { productId?: string; lines?: unknown[]; coupon?: string } = {}) {
  const hint = serverHint(eventId);
  if (!hint || !active().length || settings?.off.includes(name)) return;
  void fetch("/api/v1/tracking-event", {
    method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
    body: JSON.stringify({ name, ...hint, ...detail }),
  }).catch(() => undefined);
}

export function answerConsent(answer: Answer) {
  const before = answerFrom(document.cookie);
  saveAnswer(answer);
  if (answer === "no") {
    forgetClicks();
    waiting = [];
    // Scripts already on the page cannot be taken off it, so it opens clean.
    if (before === "yes" && started) return location.reload();
  }
  begin();
  for (const listener of listeners) listener();
}
let asked = false;
/** Opens the question again, from the footer. */
export function askAgain() { asked = true; for (const listener of listeners) listener(); }
export function closeQuestion() { asked = false; for (const listener of listeners) listener(); }

/** The text to ask with, while there is something to ask about. */
export function question(): string | null {
  if (!settings || settings.consent.mode === "off" || !active().length || ownVisits(document.cookie)) return null;
  if (asked) return settings.consent.text;
  return settings.consent.mode === "ask" && !answerFrom(document.cookie) ? settings.consent.text : null;
}
export const canAskAgain = () => Boolean(settings && settings.consent.mode !== "off" && active().length);
export function onTracking(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

