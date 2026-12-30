"use client";

// «حسابي وأمانه»: the person's own account. Where it is open now, and a
// second step for signing in. The recovery codes come before the second step
// is switched on, so losing the phone never closes the shop on its owner.
import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { CircleCheck, Copy, Download, LaptopMinimal, Smartphone } from "lucide-react";
import { api } from "@/lib/client";
import type { Device } from "@/lib/account-security";
import { ask } from "./confirm-dialog";
import { PasswordInput } from "./password-input";

type Status = { demo: boolean; secondStep: boolean; codesReady: boolean; devices: Device[] };
type Setup = { qr: string; secret: string; codes: string[] };
type Step = "start" | "codes" | "off";
const when = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

function Codes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = `أكواد استعادة مطبعتي\nكل كود بيدخّلك مرة واحدة لو الموبايل ضاع.\n\n${codes.join("\n")}\n`;
  return (
    <>
      <ul className="recovery-codes" dir="ltr">{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
      <p className="job-actions">
        <button type="button" className="button secondary" onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true))}>
          <Copy size={17} aria-hidden="true" />{copied ? "اتنسخت" : "انسخها"}</button>
        <a className="button secondary" download="matba3ty-recovery-codes.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}><Download size={17} aria-hidden="true" />نزّلها</a>
      </p>
    </>
  );
}

export function AccountSecurity() {
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Step>();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<Setup>();
  const [fresh, setFresh] = useState<string[]>();
  const [kept, setKept] = useState(false);
  const [code, setCode] = useState("");
  const load = useCallback(() => api<Status>("auth/security", undefined, "GET").then(setStatus), []);
  useEffect(() => {
    api<Status>("auth/security", undefined, "GET").then(setStatus, (problem: Error) => setError(problem.message));
  }, []);
  async function send<T>(body: object, after: (result: T) => void | Promise<unknown>) {
    setBusy(true); setError(""); setDone("");
    try { await after(await api<T>("auth/security", body)); }
    catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  }
  const close = () => { setAsking(undefined); setPassword(""); setSetup(undefined); setKept(false); setCode(""); };
  const others = status?.devices.filter((device) => device.open && !device.current) ?? [];
  const labels: Record<Step, string> = { start: "كمّل", codes: "اعمل أكواد جديدة", off: "وقّف التحقق" };

  if (!status) return error ? <p className="error" role="alert">{error}</p> : <p role="status">جاري فتح القسم…</p>;
  return (
    <div className="stack account-security">
      {error && <p className="error" role="alert">{error}</p>}
      {done && <p className="notice" role="status">{done}</p>}
      {status.demo && <p className="notice">دي نسخة تجريبية، فالصفحة للفرجة بس. الأجهزة والتحقق بيشتغلوا على الموقع الحي.</p>}

      <section className="panel stack" aria-label="الدخول بخطوتين">
        <h2>الدخول بخطوتين</h2>
        {status.secondStep && !asking && <>
          <p><CircleCheck size={19} aria-hidden="true" className="ok-mark" /> شغّال. الدخول محتاج كلمة المرور وكود من موبايلك.</p>
          <p className="job-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={() => { setFresh(undefined); setAsking("codes"); }}>أكواد استعادة جديدة</button>
            <button type="button" className="text-link" disabled={busy} onClick={() => setAsking("off")}>وقّفه</button>
          </p>
        </>}
        {!status.secondStep && !asking && <>
          <p>اختياري. لو حد عرف كلمة مرورك، برضه مش هيدخل من غير كود بيظهر على موبايلك. محتاج تطبيق زي Google Authenticator.</p>
          <button type="button" className="button" disabled={busy || status.demo} onClick={() => setAsking("start")}>شغّل الدخول بخطوتين</button>
        </>}
        {fresh && !asking && <><p><strong>دي أكوادك الجديدة، والقديمة وقفت.</strong> احفظها دلوقتي، مش هتظهر تاني.</p><Codes codes={fresh} /></>}

        {asking && !setup && (
          <form className="stack sa-name" onSubmit={(event) => {
            event.preventDefault();
            void send<Setup & { codes: string[] }>({ action: asking, password }, async (result) => {
              if (asking === "start") { setSetup(result); return; }
              if (asking === "codes") setFresh(result.codes); else { setFresh(undefined); setDone("اتوقف. الدخول بقى بكلمة المرور بس."); }
              close();
              await load();
            });
          }}>
            <label className="field">{asking === "off" ? "اكتب كلمة مرورك عشان نوقفه" : "اكتب كلمة مرورك الأول"}
              <PasswordInput value={password} required autoFocus dir="ltr" autoComplete="current-password" maxLength={300} onChange={(event) => setPassword(event.target.value)} /></label>
            <p className="job-actions">
              <button className="button" disabled={busy || !password}>{busy ? "لحظة…" : labels[asking]}</button>
              <button type="button" className="button secondary" disabled={busy} onClick={close}>رجوع</button>
            </p>
          </form>
        )}

        {setup && (
          <form className="stack" onSubmit={(event) => {
            event.preventDefault();
            void send({ action: "confirm", password, code: code.trim() }, async () => {
              close();
              setDone("تمام، الدخول بخطوتين اشتغل. المرة الجاية هنطلب منك كود الموبايل.");
              await load();
            });
          }}>
            <h3>1. احفظ أكواد الاستعادة</h3>
            <p>لو الموبايل ضاع، أي كود منهم بيرجّعك لحسابك. اكتبهم على ورقة أو احفظهم في مكان غير الموبايل.</p>
            <Codes codes={setup.codes} />
            <label className="row"><input type="checkbox" checked={kept} onChange={(event) => setKept(event.target.checked)} />حفظتهم في مكان غير موبايلي</label>
            {kept && <>
              <h3>2. صوّر الكود من التطبيق</h3>
              <div className="second-step-qr">
                <Image src={setup.qr} alt="كود QR لتطبيق التحقق" width={190} height={190} unoptimized />
                <p>افتح تطبيق التحقق، دوس +، وصوّر المربع ده. فاتح من الموبايل نفسه؟ اكتب المفتاح ده في التطبيق:<br /><code dir="ltr">{setup.secret}</code></p>
              </div>
              <label className="field sa-name">3. اكتب الـ6 أرقام اللي ظهروا
                <input value={code} required dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} onChange={(event) => setCode(event.target.value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632)).replace(/\D/g, ""))} /></label>
            </>}
            <p className="job-actions">
              <button className="button" disabled={busy || !kept || code.length !== 6}>{busy ? "لحظة…" : "شغّله"}</button>
              <button type="button" className="button secondary" disabled={busy} onClick={close}>مش دلوقتي</button>
            </p>
          </form>
        )}
      </section>

      <section className="panel stack" aria-label="الأجهزة اللي دخلت حسابك">
        <h2>الأجهزة اللي دخلت حسابك</h2>
        {!status.devices.length ? <p className="muted">الأجهزة هتظهر هنا من أول دخول جاي.</p> : <ul className="device-rows">
          {status.devices.map((device) => (
            <li key={device.id}>
              {/آيفون|أندرويد|آيباد/.test(device.name) ? <Smartphone size={20} aria-hidden="true" /> : <LaptopMinimal size={20} aria-hidden="true" />}
              <span><strong>{device.name}</strong><small>{when.format(new Date(device.at))}{device.current ? " · الجهاز ده" : device.open ? " · لسه مفتوح" : " · مقفول"}</small></span>
              {device.open && !device.current && <button type="button" className="chip-button" disabled={busy} aria-label={`خرّج ${device.name}`}
                onClick={() => void send({ action: "end", id: device.id }, async () => { setDone(`خرّجنا ${device.name}.`); await load(); })}>خرّجه</button>}
            </li>
          ))}
        </ul>}
        {others.length > 0 && <button type="button" className="button secondary" disabled={busy} onClick={async () => {
          if (await ask({ title: "تخرّج كل الأجهزة التانية؟", effect: "هيفضل حسابك مفتوح على الجهاز ده بس.", yes: "خرّجهم" }))
            void send({ action: "end-others" }, async () => { setDone("خرّجنا كل الأجهزة التانية."); await load(); });
        }}>خرّج كل الأجهزة التانية</button>}
        <small>شفت جهاز مش بتاعك؟ خرّجه وغيّر كلمة مرورك. ولو زميلك بيدخل بحسابك، الأحسن يبقى له حساب لوحده، عشان تعرف مين عمل إيه.</small>
      </section>
    </div>
  );
}
