import "server-only";
// Owner notifications (Phase 4): env-gated, off until configured.
// Telegram: TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID. Email: RESEND_API_KEY + NOTIFY_EMAIL.
// Never blocks or breaks the customer flow.
export type NotifyEvent = "order.created" | "quotation.created" | "whatsapp.lead" | "proof.feedback";
export async function notifyOwner(event: NotifyEvent, text: string): Promise<void> {
  try {
    const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
    if (token && chat) {
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: `مطبعتي — ${event}\n${text}` }),
      });
    }
    const resend = process.env.RESEND_API_KEY, to = process.env.NOTIFY_EMAIL;
    if (resend && to) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${resend}`, "content-type": "application/json" },
        body: JSON.stringify({ from: "Matba3ty <onboarding@resend.dev>", to, subject: `مطبعتي: ${event}`, text }),
      });
    }
  } catch { /* notifications never break ordering */ }
}
