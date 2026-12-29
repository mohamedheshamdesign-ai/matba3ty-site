import type { ConsentMode } from "./settings";

// The visitor's answer, kept in a first-party cookie so the server knows it
// too: what the browser may not send, the server may not send either.
export const consentCookie = "mt_consent";
export const ownVisitsCookie = "mt_notrack";
export type Answer = "yes" | "no";

const read = (cookies: string, name: string) =>
  cookies.split(/;\s*/).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);

export function answerFrom(cookies: string | null | undefined): Answer | undefined {
  const value = read(cookies ?? "", consentCookie);
  return value === "yes" || value === "no" ? value : undefined;
}
export const ownVisits = (cookies: string | null | undefined) => read(cookies ?? "", ownVisitsCookie) === "1";
export const cookieValue = (cookies: string | null | undefined, name: string) => read(cookies ?? "", name);

/** The one rule for «may this visit be measured?», the same on both sides. */
export function mayTrack(mode: ConsentMode, cookies: string | null | undefined): boolean {
  if (mode === "off" || ownVisits(cookies)) return false;
  const answer = answerFrom(cookies);
  return mode === "always" ? answer !== "no" : answer === "yes";
}

const save = (name: string, value: string, days: number) => {
  document.cookie = `${name}=${value}; Path=/; Max-Age=${days * 86_400}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
};
export const saveAnswer = (answer: Answer) => save(consentCookie, answer, 180);
export const saveOwnVisits = (mine: boolean) => save(ownVisitsCookie, mine ? "1" : "", mine ? 365 : 0);
