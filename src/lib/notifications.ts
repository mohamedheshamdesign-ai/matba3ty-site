import "server-only";
import { site } from "./discoverability";
// Owner notifications: off until the variables below exist on the server.
// Never blocks or breaks the customer flow: call it inside after().
const titles = {
  "whatsapp.lead": "طلب واتساب جديد",
  "quotation.created": "طلب عرض سعر جديد",
  "quotation.accepted": "العميل وافق على عرض السعر",
  "quotation.declined": "العميل رفض عرض السعر",
  "order.created": "طلب جديد اتسجّل",
  "proof.approve": "العميل وافق على التصميم",
  "proof.revise": "العميل طلب تعديل في التصميم",
  test: "رسالة تجربة",
};
export type NotifyEvent = keyof typeof titles;

type Message = { subject: string; text: string };
interface Channel {
  id: "telegram" | "email";
  name: string;
  variables: readonly string[];
  request: (message: Message, value: (name: string) => string) => [string, RequestInit];
  /** What an answer means, in words the owner can act on. */
  problem: (status: number) => string;
}
const channels: Channel[] = [
  {
    id: "telegram", name: "تليجرام", variables: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
    request: ({ subject, text }, value) => [`https://api.telegram.org/bot${value("TELEGRAM_BOT_TOKEN")}/sendMessage`, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: value("TELEGRAM_CHAT_ID"), text: `${subject}\n${text}` }),
    }],
    problem: (status) => status === 401 || status === 404 ? "توكن البوت غلط أو اتلغى."
      : status === 400 || status === 403 ? "رقم المحادثة غلط، أو لسه ما بعتّش Start للبوت." : "تليجرام رفض الرسالة. جرّب بعد شوية.",
  },
  {
    id: "email", name: "البريد", variables: ["RESEND_API_KEY", "NOTIFY_EMAIL"],
    request: ({ subject, text }, value) => ["https://api.resend.com/emails", {
      headers: { authorization: `Bearer ${value("RESEND_API_KEY")}`, "content-type": "application/json" },
      body: JSON.stringify({ from: "Matba3ty <onboarding@resend.dev>", to: value("NOTIFY_EMAIL"), subject, text }),
    }],
    problem: (status) => status === 401 ? "مفتاح خدمة البريد غلط."
      : status === 403 || status === 422 ? "العنوان مش مسموح. من غير دومين متوثّق، الخدمة بتبعت لبريد صاحب الحساب بس." : "خدمة البريد رفضت الرسالة. جرّب بعد شوية.",
  },
];
const value = (name: string) => process.env[name]?.trim() ?? "";
const missing = (channel: Channel) => channel.variables.filter((name) => !value(name));

/** Names only: which channel works and which variables are not there yet. */
export const notificationChannels = () => channels.map((channel) => ({
  id: channel.id, name: channel.name, ready: !missing(channel).length, missing: missing(channel),
}));
export type NotificationChannel = ReturnType<typeof notificationChannels>[number];

async function send(channel: Channel, message: Message): Promise<{ ok: boolean; problem?: string }> {
  try {
    const [url, init] = channel.request(message, value);
    const response = await fetch(url, { ...init, method: "POST", signal: AbortSignal.timeout(8_000) });
    if (response.ok) return { ok: true };
    console.error(`[notify] ${channel.id} answered ${response.status}`);
    return { ok: false, problem: channel.problem(response.status) };
  } catch (error) {
    // The address of the Telegram request holds the token: log the kind only.
    console.error(`[notify] ${channel.id} failed: ${error instanceof Error ? error.name : "unknown"}`);
    return { ok: false, problem: "الاتصال ما وصلش. جرّب بعد شوية." };
  }
}
const message = (event: NotifyEvent, text: string): Message => ({
  subject: `مطبعتي: ${titles[event]}`,
  text: `${text}\n\nافتح الداشبورد: ${new URL("/admin", site).href}`,
});

export async function notifyOwner(event: NotifyEvent, text: string): Promise<void> {
  // Each channel on its own, so one failing never silences the other.
  await Promise.all(channels.filter((channel) => !missing(channel).length).map((channel) => send(channel, message(event, text))));
}

/** One real message through every channel that is set up. */
export async function testNotifications() {
  const words = message("test", "لو وصلتك الرسالة دي يبقى التنبيهات شغالة.");
  return Promise.all(channels.filter((channel) => !missing(channel).length).map(async (channel) => ({
    id: channel.id, name: channel.name, ...await send(channel, words),
  })));
}
