"use client";

// Where the owner sees whether a new order really reaches their phone.
import { useState } from "react";
import { api } from "@/lib/client";
import type { NotificationChannel } from "@/lib/notifications";

type Answer = { id: string; name: string; ok: boolean; problem?: string };
const howTo: Record<NotificationChannel["id"], string[]> = {
  telegram: [
    "في تليجرام كلّم BotFather وابعتله ‎/newbot‎، وهيديك كود طويل للبوت.",
    "افتح البوت الجديد واضغط Start، عشان يقدر يبعتلك.",
    "هات رقم محادثتك من بوت زي userinfobot.",
    "حط القيمتين في إعدادات الاستضافة بالأسماء اللي تحت، وانشر الموقع تاني.",
  ],
  email: [
    "اعمل حساب على Resend وهات منه مفتاح.",
    "حط المفتاح والبريد اللي عايز التنبيه يوصله في إعدادات الاستضافة بالأسماء اللي تحت، وانشر الموقع تاني.",
  ],
};
const events = ["ضغطة واتساب جديدة من الموقع", "طلب عرض سعر جديد", "موافقة العميل على العرض أو رفضه", "طلب جديد سجّله حد من الفريق", "موافقة العميل على التصميم أو طلب تعديل"];

export function Alerts({ channels }: { channels: NotificationChannel[] }) {
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<Answer[]>();
  const [error, setError] = useState("");
  const ready = channels.some((channel) => channel.ready);
  async function test() {
    setBusy(true);
    setError("");
    setAnswers(undefined);
    try { setAnswers(await api<Answer[]>("admin/notifications", {})); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "ما قدرناش نبعت التجربة. جرّب تاني."); }
    finally { setBusy(false); }
  }
  return (
    <div className="stack">
      <section className="panel stack">
        <p>{ready ? "أول ما يحصل حاجة من دول، بتوصلك رسالة على طول:" : "التنبيهات لسه مش متوصلة. لما توصلها، هتوصلك رسالة أول ما يحصل حاجة من دول:"}</p>
        <ul className="alert-events">{events.map((event) => <li key={event}>{event}</li>)}</ul>
        {ready && <div className="pm-row">
          <button type="button" className="button" disabled={busy} onClick={() => void test()}>{busy ? "بنبعت…" : "ابعت رسالة تجربة"}</button>
        </div>}
        <div role="status" className="stack">
          {answers?.map((answer) => <p key={answer.id} className={answer.ok ? "notice" : "error"}>
            {answer.name}: {answer.ok ? "الرسالة اتبعتت. بص على موبايلك." : answer.problem}
          </p>)}
        </div>
        {error && <p role="alert" className="error">{error}</p>}
      </section>
      {channels.map((channel) => (
        <section key={channel.id} className="panel stack" aria-label={channel.name}>
          <div className="pm-row pm-between">
            <h2>{channel.name}</h2>
            <span className="job-status" data-tone={channel.ready ? "green" : "orange"}>{channel.ready ? "متوصل" : "مش متوصل"}</span>
          </div>
          {!channel.ready && <>
            <ol className="alert-steps">{howTo[channel.id].map((step) => <li key={step}>{step}</li>)}</ol>
            <p className="muted">الناقص: {channel.missing.map((name) => <code key={name} dir="ltr">{name}</code>)}</p>
            <p className="muted">القيم دي سرية. اكتبها في إعدادات الاستضافة بس، مش هنا ولا في رسالة.</p>
          </>}
        </section>
      ))}
    </div>
  );
}
