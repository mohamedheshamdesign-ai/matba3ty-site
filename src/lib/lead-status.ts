// Where the follow-up of a WhatsApp press stands. Four stages staff choose
// from; the older five stay readable, so saved records need no change.
export const leadStages = {
  new: "جديد",
  following: "بنتابع معاه",
  converted: "اتحوّل لطلب",
  lost: "ماكمّلش",
} as const;
export type LeadStage = keyof typeof leadStages;

export const whatsappLeadStatuses = [
  "new", "following", "converted", "lost",
  // Saved before 29 December 2026.
  "contacted", "waiting_details", "quote_created", "done",
] as const;
export type WhatsAppLeadStatus = (typeof whatsappLeadStatuses)[number];

/** The stage an older value belongs to. «انتهت المتابعة» never said how it
 * ended, so it keeps its own name instead of being called a sale or a loss. */
export function leadStage(status: WhatsAppLeadStatus): LeadStage | "done" {
  return status === "contacted" || status === "waiting_details" || status === "quote_created" ? "following" : status;
}
export function leadStageName(status: WhatsAppLeadStatus): string {
  const stage = leadStage(status);
  return stage === "done" ? "انتهت المتابعة" : leadStages[stage];
}
/** Nothing left to follow up. */
export const leadFinished = (status: WhatsAppLeadStatus) =>
  status === "done" || status === "converted" || status === "lost";
