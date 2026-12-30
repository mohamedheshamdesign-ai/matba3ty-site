import "server-only";
import { createHash } from "node:crypto";
import type { Clicks } from "./clicks";
import { compact, itemIds, shownValue, type SentEvent } from "./events";
import { platforms } from "./platforms";
import type { Kind, ServerPlatform } from "./settings";

// The server's own copy of an event, in each platform's format. Used for the
// moments that matter to a sale, because a phone can block or lose the
// browser's copy. The browser and the server use one event number, so the
// platform counts the two as one.

/** What we know about the visitor who agreed, as their browser said it. */
export interface Visitor {
  ip?: string;
  agent?: string;
  page?: string;
  fbp?: string;
  fbc?: string;
  ttp?: string;
  scid?: string;
  ga?: { client?: string; session?: string };
  clicks?: Clicks;
  /** The one kind they agreed to. Left out when they agreed to everything. */
  only?: Kind;
}
export interface Outgoing {
  event: SentEvent;
  /** Seconds since 1970. */
  at: number;
  visitor: Visitor;
  /** SHA-256 only. The number itself never enters this file's output. */
  phone?: string;
  testCode?: string;
  /** Settled when the event happened, so a later change of settings cannot
   * reveal a value that was held back. */
  sendPreliminary: boolean;
}
export type Sent = { ok: true; note?: string } | { ok: false; reason: string; retry: boolean };

/** 01012345678 and +20 101 234 5678 are one phone: 201012345678. */
export function egyptianPhone(raw: string | undefined): string | undefined {
  const digits = (raw ?? "").replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/\D/g, "");
  const local = digits.replace(/^(?:0020|20)?0?/, "");
  return /^1[0125]\d{8}$/.test(local) ? `20${local}` : undefined;
}
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
/** Each platform hashes the number its own way: TikTok keeps the plus sign. */
export const hashedPhone = (raw: string | undefined, plus = false) => {
  const phone = egyptianPhone(raw);
  return phone && sha(plus ? `+${phone}` : phone);
};

/** How old an event may be when it arrives. A later one is refused, and at
 * Meta it takes the whole request down with it. */
export const maxAgeHours: Record<ServerPlatform, number> = { meta: 7 * 24 - 2, snapchat: 7 * 24 - 2, tiktok: 7 * 24 - 2, ga4: 71 };

const fbc = ({ fbc: cookie, clicks }: Visitor) => cookie ?? (clicks?.fbclid ? `fb.1.${clicks.at ?? Date.now()}.${clicks.fbclid}` : undefined);

type Request = { url: string; headers?: Record<string, string>; body: unknown };
/** The request itself, apart from sending it, so a test can read it. */
export function buildRequest(platform: ServerPlatform, account: string, token: string, out: Outgoing): Request | null {
  const { event, visitor, at } = out;
  const mapped = platforms[platform].mapEvent(event, { sendPreliminary: out.sendPreliminary });
  if (!mapped) return null;
  switch (platform) {
    case "meta": return {
      url: `https://graph.facebook.com/v27.0/${account}/events`,
      body: compact({
        data: [compact({
          event_name: mapped.name, event_time: at, event_id: event.id, action_source: "website", event_source_url: visitor.page,
          user_data: compact({ ph: out.phone ? [out.phone.split(" ")[0]] : undefined, client_ip_address: visitor.ip, client_user_agent: visitor.agent, fbp: visitor.fbp, fbc: fbc(visitor) }),
          custom_data: mapped.data,
        })],
        access_token: token, test_event_code: out.testCode,
      }),
    };
    case "tiktok": return {
      url: "https://business-api.tiktok.com/open_api/v1.3/event/track/", headers: { "Access-Token": token },
      body: compact({
        event_source: "web", event_source_id: account, test_event_code: out.testCode,
        data: [compact({
          event: mapped.name, event_time: at, event_id: event.id,
          user: compact({ phone: out.phone?.split(" ")[1], ip: visitor.ip, user_agent: visitor.agent, ttclid: visitor.clicks?.ttclid, ttp: visitor.ttp }),
          page: compact({ url: visitor.page }), properties: mapped.data,
        })],
      }),
    };
    case "snapchat": {
      const value = shownValue(event.data, out.sendPreliminary);
      return {
        url: `https://tr.snapchat.com/v3/${account}/events?access_token=${encodeURIComponent(token)}`,
        body: { data: [compact({
          event_name: mapped.name, event_time: at * 1000, event_id: event.id, action_source: "WEB", event_source_url: visitor.page,
          user_data: compact({ ph: out.phone ? [out.phone.split(" ")[0]] : undefined, client_ip_address: visitor.ip, client_user_agent: visitor.agent, sc_click_id: visitor.clicks?.ScCid, sc_cookie1: visitor.scid }),
          custom_data: compact({ content_ids: itemIds(event.data), value, currency: value === undefined ? undefined : "EGP", num_items: event.data.items?.length || undefined, order_id: event.data.orderNumber }),
        })] },
      };
    }
    case "ga4": {
      // Google joins this to the visit by the visit's own numbers. Without
      // them it would count a visitor who was never there.
      if (!visitor.ga?.client) return null;
      return {
        url: `https://www.google-analytics.com/mp/collect?measurement_id=${account}&api_secret=${encodeURIComponent(token)}`,
        body: compact({
          client_id: visitor.ga.client, timestamp_micros: at * 1_000_000, consent: visitor.only === "visits" ? { ad_user_data: "DENIED", ad_personalization: "DENIED" } : { ad_user_data: "GRANTED", ad_personalization: "GRANTED" },
          events: [{ name: mapped.name, params: { ...mapped.data, ...(visitor.ga.session && { session_id: visitor.ga.session }), engagement_time_msec: 1 } }],
        }),
      };
    }
  }
}

/** A platform's answer in words the owner can act on. Its own text is kept
 * short and never holds the token. */
export function reasonFor(platform: ServerPlatform, status: number, answer: unknown, token: string): { reason: string; retry: boolean } {
  const body = (answer ?? {}) as { error?: { code?: number; message?: string; error_user_msg?: string }; code?: number; message?: string; reason?: string };
  const code = platform === "meta" ? body.error?.code : body.code;
  if (status === 401 || code === 190 || code === 40105 || code === 40104) return { reason: "التوكن غلط أو مدته خلصت. هات توكن جديد من المنصة.", retry: false };
  if (status === 403 || code === 10 || code === 200 || code === 40001) return { reason: "التوكن ملوش صلاحية على الرقم ده. اعمل التوكن من نفس الحساب.", retry: false };
  if (status === 429 || code === 4 || code === 17 || code === 40100) return { reason: "المنصة مشغولة. هنجرّب تاني.", retry: true };
  if (status >= 500) return { reason: "المنصة نفسها واقعة دلوقتي. هنجرّب تاني.", retry: true };
  const said = String(body.error?.error_user_msg ?? body.error?.message ?? body.reason ?? body.message ?? "").split(token).join("…").replace(/[A-Za-z0-9_-]{40,}/g, "…").slice(0, 160);
  return { reason: `المنصة رفضت الحدث${said ? `: ${said}` : ` (رد ${status}).`}`, retry: false };
}

export async function sendOut(platform: ServerPlatform, request: Request, token: string, fetcher: typeof fetch = fetch): Promise<Sent> {
  let reply: Response;
  try {
    reply = await fetcher(request.url, {
      method: "POST", headers: { "content-type": "application/json", ...request.headers }, body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(5_000), redirect: "error",
    });
  } catch {
    // The address can hold the token, so the error itself is never passed on.
    return { ok: false, reason: "المنصة ما ردّتش في 5 ثواني. هنجرّب تاني.", retry: true };
  }
  const answer: unknown = await reply.json().catch(() => null);
  const code = (answer as { code?: number } | null)?.code;
  if (reply.ok && !(platform === "tiktok" && code !== 0))
    return { ok: true, ...(platform === "ga4" && { note: "جوجل بتستلم من غير ما تأكد." }) };
  return { ok: false, ...reasonFor(platform, reply.status, answer, token) };
}
