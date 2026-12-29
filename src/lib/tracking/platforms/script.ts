import type { PlatformId } from "../settings";

export type ScriptState = "loading" | "ready" | "blocked";
const states = new Map<string, ScriptState>();
const owners = new Map<PlatformId, string>();
let owner: PlatformId | undefined;

/** Adds one outside script to the page, once. The address is always built from
 * a fixed host and a number that was checked on the server. */
export function addScript(src: string, loaded?: () => void) {
  if (owner && !owners.has(owner)) owners.set(owner, src);
  if (states.has(src)) return;
  states.set(src, "loading");
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  script.onload = () => { states.set(src, "ready"); loaded?.(); };
  script.onerror = () => { states.set(src, "blocked"); };
  document.head.append(script);
}
/** The Google tag is one script for two platforms: the second only shares it. */
export function shareScript(prefix: string): boolean {
  const src = [...states.keys()].find((item) => item.startsWith(prefix));
  if (src && owner) owners.set(owner, src);
  return Boolean(src);
}
/** Runs a platform's own loading, and remembers which script is its own. */
export function loadAs(id: PlatformId, load: () => void) {
  owner = id;
  try { load(); } finally { owner = undefined; }
}
/** Whether a platform's script really opened here, which is the only honest
 * word a browser can give about its own copy of an event. */
export const scriptState = (id: PlatformId): ScriptState => states.get(owners.get(id) ?? "") ?? "loading";

type Anything = (...args: unknown[]) => void;
/** The page's window, as the platforms' own snippets use it. */
export const page = () => window as unknown as Record<string, unknown> & { [name: string]: Anything };
