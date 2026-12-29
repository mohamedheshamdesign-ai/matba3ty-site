import "server-only";
import { site } from "./discoverability";
// Owner notifications (Phase 4): env-gated, off until configured.
// Telegram: TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID. Email: RESEND_API_KEY + NOTIFY_EMAIL.
// Never blocks or breaks the customer flow: call it inside after().
const titles = {
  "whatsapp.lead": "طلب واتساب جديد",
  "quotation.created": "طلب عرض سعر جديد",
  "proof.approve": "العميل وافق على التصميم",
  "proof.revise": "العميل طلب تعديل في التصميم",
};
export type NotifyEvent = keyof typeof titles;

async function send(channel: string, url: string, init: RequestInit) {
  try {
    const response = await fetch(url, { ...init, method: "POST", signal: AbortSignal.timeout(8_000) });
    if (!response.ok) console.error(`[notify] ${channel} answered ${response.status}`);
  } catch (error) {
    // The address of the Telegram request holds the token: log the kind only.
    console.error(`[notify] ${channel} failed: ${error instanceof Error ? error.name : "unknown"}`);
  }
}

export async function notifyOwner(event: NotifyEvent, text: string): Promise<void> {
  const title = `مطبعتي: ${titles[event]}`;
  const message = `${text}\n\nافتح الداشبورد: ${new URL("/admin", site).href}`;
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  const resend = process.env.RESEND_API_KEY, to = process.env.NOTIFY_EMAIL;
  // Each channel on its own, so one failing never silences the other.
  await Promise.all([
    token && chat && send("telegram", `https://api.telegram.org/bot${token}/sendMessage`, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: `${title}\n${message}` }),
    }),
    resend && to && send("email", "https://api.resend.com/emails", {
      headers: { authorization: `Bearer ${resend}`, "content-type": "application/json" },
      body: JSON.stringify({ from: "Matba3ty <onboarding@resend.dev>", to, subject: title, text: message }),
    }),
  ]);
}
