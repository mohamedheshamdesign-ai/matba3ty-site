import type { Kind, LabelEvent, PlatformId } from "../settings";
import type { SentEvent } from "../events";

/** What a platform's own page calls the event, and with which details. */
export type Mapped = { name: string; data: Record<string, unknown> };
export interface MapOptions {
  sendPreliminary: boolean;
  labels?: Partial<Record<LabelEvent, string>>;
}

/** A platform is one file with this shape. Adding one changes no other. */
export interface Platform {
  id: PlatformId;
  /** Hosts its scripts, pictures and requests use, for the page policy. */
  hosts: { script?: string[]; connect?: string[]; img?: string[]; frame?: string[] };
  /** Our event in its words, or nothing when it has no such event. */
  mapEvent: (event: SentEvent, options: MapOptions) => Mapped | null;
  /** Puts its script on the page, once, after the visitor agreed, and passes
   * on what they agreed to. */
  load: (ids: string[], agreed: readonly Kind[]) => void;
  send: (event: SentEvent, mapped: Mapped, ids: string[]) => void;
  /** It counts pages by itself, so ours must not be added. */
  ownPageViews?: true;
}
