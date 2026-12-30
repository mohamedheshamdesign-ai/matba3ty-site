// What this browser remembers about its own events. Two short lists, and both
// go when the visitor takes the yes back.

const list = (storage: () => Storage, key: string, most: number) => ({
  read(): string[] {
    try {
      const kept: unknown = JSON.parse(storage().getItem(key) ?? "[]");
      return Array.isArray(kept) ? kept.filter((item): item is string => typeof item === "string").slice(-most) : [];
    } catch { return []; }
  },
  add(value: string) {
    try { storage().setItem(key, JSON.stringify([...this.read().filter((item) => item !== value), value].slice(-most))); } catch { /* storage may be closed */ }
  },
  forget() { try { storage().removeItem(key); } catch { /* best effort */ } },
});
/** Moments that count once in a visit, however often they are pressed. */
export const toldOnce = list(() => sessionStorage, "mt_told", 40);
/** The numbers of everything told to the server, so it can be asked to forget
 * them. */
export const KEPT_EVENTS = 40;
export const keptEvents = list(() => localStorage, "mt_events", KEPT_EVENTS);
