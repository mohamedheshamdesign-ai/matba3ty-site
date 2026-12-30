import { kinds, type ConsentMode, type Kind } from "./settings";

// The visitor's answer, kept in a first-party cookie so the server knows it
// too: what the browser may not send, the server may not send either.
export const consentCookie = "mt_consent";
export const ownVisitsCookie = "mt_notrack";
/** Everything, nothing, or one kind alone. */
export type Answer = "yes" | "no" | Kind;

const read = (cookies: string, name: string) =>
  cookies.split(/;\s*/).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);

export function answerFrom(cookies: string | null | undefined): Answer | undefined {
  const value = read(cookies ?? "", consentCookie);
  return value === "yes" || value === "no" || kinds.includes(value as Kind) ? value as Answer : undefined;
}
export const ownVisits = (cookies: string | null | undefined) => read(cookies ?? "", ownVisitsCookie) === "1";
export const cookieValue = (cookies: string | null | undefined, name: string) => read(cookies ?? "", name);

/** The one rule for «what may this visit be measured for?», the same on both
 * sides. */
export function agreedKinds(mode: ConsentMode, cookies: string | null | undefined): readonly Kind[] {
  if (mode === "off" || ownVisits(cookies)) return [];
  const answer = answerFrom(cookies) ?? (mode === "always" ? "yes" : "no");
  return answer === "yes" ? kinds : answer === "no" ? [] : [answer];
}
export const mayTrack = (mode: ConsentMode, cookies: string | null | undefined) => agreedKinds(mode, cookies).length > 0;

const save = (name: string, value: string, days: number) => {
  document.cookie = `${name}=${value}; Path=/; Max-Age=${days * 86_400}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
};
export const saveAnswer = (answer: Answer) => save(consentCookie, answer, 180);
/** The names the platforms' scripts write their own numbers under. */
const theirs = /^(?:_ga|_ga_.+|_gcl_.+|_fbp|_fbc|_ttp|_tt_.+|_scid.*|_sctr|_clck|_clsk|_uet[sv]id|_pin_unauth|_twclid)$/;
export function forgetPlatformCookies() {
  const names = document.cookie.split(/;\s*/).map((part) => part.split("=")[0]).filter((name) => theirs.test(name));
  // They are written for the widest domain the browser allows.
  const parts = location.hostname.split("."), domains = ["", ...parts.slice(0, -1).map((_, at) => `; Domain=${parts.slice(at).join(".")}`)];
  for (const name of names) for (const domain of domains) document.cookie = `${name}=; Path=/; Max-Age=0${domain}`;
}
export const saveOwnVisits = (mine: boolean) => save(ownVisitsCookie, mine ? "1" : "", mine ? 365 : 0);
