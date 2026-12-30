"use client";

import { type Ref, useImperativeHandle, useRef, useState } from "react";
import {
  BadgeCheck, Calculator, ClipboardList, Megaphone, MessageCircle, Package, SlidersHorizontal, UserCog, Users,
} from "lucide-react";
import { api } from "@/lib/client";
import { isStaging } from "@/lib/staging";
import type { Permission, Staff } from "@/lib/schema";
import type { Action, Data, EditorGuard } from "./admin";
import { EditPage, RowMenu } from "./row-menu";
import { ask } from "./confirm-dialog";
import { PasswordInput } from "./password-input";

/** What each permission opens, in the words of the side list. */
const access: { key: Permission; name: string; opens: string; care?: string }[] = [
  { key: "orders", name: "الطلبات والعملاء", opens: "الطلبات، عروض الأسعار، الإنتاج، العملاء، والطلب السريع" },
  { key: "leads", name: "طلبات واتساب", opens: "اسم العميل ورقمه واللي اختاره من المتجر" },
  { key: "catalog", name: "المنتجات والأسعار", opens: "المنتجات، الأسعار، الاختيارات، الورق، الشحن، والخصومات" },
  { key: "settings", name: "شكل المتجر", opens: "واجهة المتجر والصور وبيانات التواصل", care: "فيها رقم واتساب المتجر" },
  { key: "marketing", name: "الإعلانات والتتبّع", opens: "أرقام المنصات، سجل الأحداث، وروابط الحملات. التوكن بيغيّره المدير بس" },
  { key: "finance", name: "الفلوس والأرباح", opens: "فلوس الطلبات، المصاريف، المخزون، والمبيعات" },
  { key: "staff", name: "الحسابات", opens: "يشوف الحسابات ويوقفها، من غير ما يغيّر صلاحيات حد" },
  { key: "backup", name: "نسخة احتياطية", opens: "تحميل ملف فيه كل بيانات المطبعة", care: "إديها لحد تثق فيه جدًا" },
];

/** Ready-made jobs, so most accounts need one tap. */
const jobs: { id: string; name: string; hint: string; icon: typeof Users; permissions: Permission[] }[] = [
  { id: "service", name: "خدمة عملاء", hint: "يرد على الطلبات ويتابعها", icon: MessageCircle, permissions: ["orders", "leads"] },
  { id: "production", name: "إنتاج وتجهيز", hint: "يمشي الطلب لحد التسليم", icon: ClipboardList, permissions: ["orders"] },
  { id: "products", name: "منتجات وأسعار", hint: "يضيف ويعدّل المنتجات", icon: Package, permissions: ["catalog"] },
  { id: "content", name: "تسويق ومحتوى", hint: "يغيّر صور وكلام المتجر", icon: Megaphone, permissions: ["settings"] },
  { id: "accounts", name: "محاسب", hint: "المصاريف والمبيعات والمخزون", icon: Calculator, permissions: ["finance"] },
  { id: "assistant", name: "مدير مساعد", hint: "كل الشغل من غير الحسابات", icon: UserCog, permissions: ["catalog", "orders", "leads", "finance", "settings"] },
];
const defaultPermissions: Record<Staff["role"], Permission[]> = {
  owner: access.map((item) => item.key), accountant: ["finance"], sales: ["orders"],
};
const granted = (person: Pick<Staff, "role" | "permissions">) =>
  person.role === "owner" || !person.permissions.length ? defaultPermissions[person.role] : person.permissions;
const sameList = (left: Permission[], right: Permission[]) =>
  left.length === right.length && left.every((item) => right.includes(item));

const readableRole = { owner: "المدير الرئيسي", accountant: "حساب محدود", sales: "حساب محدود" } as const;
/** The first owner record is created with name = login name, which reads like
 * a technical ID. Show a readable name instead; internal IDs never render. */
export function accountDisplayName(person: Staff) {
  const name = person.name?.trim() ?? "";
  const looksTechnical = !name || name === person.username || /^[a-z0-9._-]+$/i.test(name);
  return looksTechnical ? readableRole[person.role] : name;
}
export function accountJob(person: Pick<Staff, "role" | "permissions">) {
  if (person.role === "owner") return "سوبر أدمن";
  return jobs.find((job) => sameList(job.permissions, granted(person)))?.name ?? "صلاحيات مخصصة";
}

function temporaryPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const text = Array.from(bytes, (value) => letters[value % letters.length]).join("");
  return `${text.slice(0, 4)}-${text.slice(4, 8)}-${text.slice(8)}`;
}

type Access = Pick<Staff, "role" | "permissions">;
/** One question («شغله إيه؟»), then the exact list for whoever wants it. */
function AccessPicker({ value, onChange }: { value: Access; onChange: (value: Access) => void }) {
  const list = granted(value);
  const manager = value.role === "owner";
  const job = manager ? "owner" : jobs.find((item) => sameList(item.permissions, list))?.id ?? "custom";
  const [custom, setCustom] = useState(job === "custom");
  const pick = (id: string) => {
    setCustom(id === "custom");
    if (id === "owner") return onChange({ role: "owner", permissions: [] });
    const preset = jobs.find((item) => item.id === id);
    onChange({ role: "sales", permissions: preset?.permissions ?? (manager ? ["orders"] : list) });
  };
  const selected = custom && !manager ? "custom" : job;
  const cards = [
    ...jobs,
    { id: "custom", name: "أختار بنفسي", hint: "علّم على اللي يقدر يشوفه", icon: SlidersHorizontal },
    { id: "owner", name: "سوبر أدمن", hint: "كل حاجة، ومعاها إضافة الحسابات", icon: BadgeCheck },
  ];
  return (
    <>
      <fieldset className="sa-jobs">
        <legend>شغله إيه؟</legend>
        {cards.map(({ id, name, hint, icon: Icon }) => (
          <label key={id} className="sa-job">
            <input type="radio" name="account-job" value={id} checked={selected === id} onChange={() => pick(id)} />
            <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
            <span><strong>{name}</strong><small>{hint}</small></span>
          </label>
        ))}
      </fieldset>
      {manager ? (
        <p className="notice">الحساب ده بيشوف ويعدّل كل حاجة، ويقدر يضيف حسابات ويغيّر كلمات المرور. إديه لحد تثق فيه بس.</p>
      ) : (
        <fieldset className="sa-access">
          <legend>يقدر يشوف ويعدّل</legend>
          {access.map((item) => {
            const on = list.includes(item.key);
            return (
              <label key={item.key} className="sa-access-row" data-on={on || undefined}>
                <input type="checkbox" role="switch" checked={on}
                  // The last one stays on: an account with nothing to open is a stopped account.
                  disabled={on && list.length === 1}
                  onChange={() => {
                    setCustom(true);
                    onChange({ role: "sales", permissions: on ? list.filter((key) => key !== item.key) : [...list, item.key] });
                  }} />
                <span><strong>{item.name}</strong><small>{on && list.length === 1 ? "لازم يفتح حاجة واحدة على الأقل. عايز تمنعه خالص؟ وقّف الحساب نفسه." : item.opens}</small></span>
                {item.care && <em>{item.care}</em>}
              </label>
            );
          })}
        </fieldset>
      )}
    </>
  );
}

function PasswordStep({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="field">
      <label htmlFor="account-password">{label}</label>
      <div className="sa-password">
        <PasswordInput id="account-password" value={value} minLength={12} maxLength={128} required dir="ltr"
          autoComplete="new-password" autoCapitalize="none" spellCheck={false} onChange={(event) => onChange(event.target.value)} />
        <button type="button" className="button secondary" onClick={() => onChange(temporaryPassword())}>اقترح كلمة</button>
      </div>
      <small>12 حرف على الأقل. سلّمها له بنفسك، والنظام هيطلب منه يغيّرها أول ما يدخل.</small>
    </div>
  );
}

type Shared = { busy: boolean; action: Action; editorGuard: Ref<EditorGuard>; version: string; done: () => void };

function NewAccount({ busy, action, editorGuard, version, done }: Shared) {
  const [value, setValue] = useState({ name: "", username: "", email: "", password: "" });
  const [rights, setRights] = useState<Access>({ role: "sales", permissions: jobs[0].permissions });
  const saved = useRef(false);
  useImperativeHandle(editorGuard, (): EditorGuard => ({
    version, changed: () => !saved.current && Object.values(value).some(Boolean),
  }), [version, value]);
  const set = (key: keyof typeof value) => (text: string) => setValue({ ...value, [key]: text });
  return (
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      void action(async () => {
        await api("admin/staff", { ...value, username: value.username.trim().toLowerCase(), ...rights });
        saved.current = true;
        done();
      }, `اتعمل حساب ${value.name}. اسم الدخول: ${value.username}. سلّمه كلمة المرور المؤقتة بنفسك.`);
    }}>
      <div className="pm-pair">
        <label className="field">اسمه<input value={value.name} required maxLength={120} autoComplete="off" onChange={(event) => set("name")(event.target.value)} /></label>
        <label className="field">
          اسم الدخول
          <input value={value.username} required dir="ltr" minLength={3} maxLength={32} pattern="[A-Za-z0-9_\-]+" autoComplete="off" autoCapitalize="none" spellCheck={false}
            placeholder="ahmed" onChange={(event) => set("username")(event.target.value)} />
          <small>حروف إنجليزي وأرقام من غير مسافات.</small>
        </label>
        <label className="field">
          بريده
          <input value={value.email} type="email" required dir="ltr" maxLength={200} autoComplete="off" onChange={(event) => set("email")(event.target.value)} />
          <small>للدخول بس. مش هنبعتله رسايل.</small>
        </label>
        <PasswordStep label="كلمة مرور مؤقتة" value={value.password} onChange={set("password")} />
      </div>
      <AccessPicker value={rights} onChange={setRights} />
      <div className="row">
        <button className="button" disabled={busy}>إنشاء الحساب</button>
        <button type="button" className="button secondary" disabled={busy} onClick={done}>إلغاء</button>
      </div>
    </form>
  );
}

function EditAccount({ person, manager, busy, action, editorGuard, version, done }: Shared & { person: Staff; manager: boolean }) {
  const [value, setValue] = useState(person);
  const saved = useRef(false);
  useImperativeHandle(editorGuard, (): EditorGuard => ({
    version, changed: () => !saved.current && JSON.stringify(value) !== JSON.stringify(person),
  }), [version, value, person]);
  return (
    <form className="stack" onSubmit={(event) => {
      event.preventDefault();
      void action(async () => {
        await api("admin/staff", value, "PATCH");
        saved.current = true;
        done();
      }, `اتحفظ حساب ${accountDisplayName(value)}.`);
    }}>
      <label className="field sa-name">
        الاسم الظاهر
        <input value={value.name} required maxLength={120} onChange={(event) => setValue({ ...value, name: event.target.value })} />
        <small>بيظهر في الحسابات وسجل النشاط. اسم الدخول نفسه مش بيتغيّر.</small>
      </label>
      {manager
        ? <AccessPicker value={value} onChange={(rights) => setValue({ ...value, ...rights })} />
        : <p className="notice">الصلاحيات بيغيّرها السوبر أدمن بس.</p>}
      <button className="button" disabled={busy}>حفظ</button>
    </form>
  );
}

function NewPassword({ person, busy, action, done }: { person: Staff; busy: boolean; action: Action; done: () => void }) {
  const [password, setPassword] = useState("");
  return (
    <form className="stack sa-name" onSubmit={(event) => {
      event.preventDefault();
      void action(async () => {
        await api("admin/staff/password", { id: person.id, password }, "PATCH");
        done();
      }, `اتغيّرت كلمة مرور ${accountDisplayName(person)}، وأي جهاز كان فاتح الحساب هيطلع منه.`);
    }}>
      <PasswordStep label="كلمة مرور مؤقتة جديدة" value={password} onChange={setPassword} />
      <button className="button" disabled={busy}>حفظ كلمة المرور</button>
    </form>
  );
}

/** Accounts: a table, then a full page for adding, editing or a password. */
export function StaffAccounts({ data, action, busy, editorGuard }: {
  data: Data; action: Action; busy: boolean; editorGuard: Ref<EditorGuard>;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<{ mode: "new" } | { mode: "edit" | "password"; id: string }>();
  const manager = data.person.role === "owner";
  const people = data.staff.some((person) => person.id === data.person.id) ? data.staff : [data.person, ...data.staff];
  const back = () => setPage(undefined);
  const shared = { busy, action, editorGuard, version: data.version, done: back };
  if (page?.mode === "new")
    return <EditPage title="حساب جديد" backLabel="رجوع للحسابات" onBack={back}><NewAccount {...shared} /></EditPage>;
  const person = page && people.find((item) => item.id === page.id);
  if (page && person)
    return (
      <EditPage key={person.id} title={page.mode === "edit" ? `حساب ${accountDisplayName(person)}` : `كلمة مرور ${accountDisplayName(person)}`}
        backLabel="رجوع للحسابات" onBack={back}>
        {page.mode === "edit"
          ? <EditAccount key={JSON.stringify(person)} person={person} manager={manager} {...shared} />
          : <NewPassword person={person} busy={busy} action={action} done={back} />}
      </EditPage>
    );
  const needle = query.trim().toLowerCase();
  const visible = people.filter((item) => `${accountDisplayName(item)} ${item.username ?? ""}`.toLowerCase().includes(needle));
  return (
    <div className="stack">
      <div className="row between sa-head">
        <label className="field">بحث<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="الاسم أو اسم الدخول" /></label>
        {manager && !isStaging() && <button type="button" className="button" onClick={() => setPage({ mode: "new" })}>إضافة حساب</button>}
      </div>
      <section className="admin-table-wrap" aria-label="الحسابات">
        <table className="admin-table sa-table">
          <thead><tr><th>الاسم</th><th>شغله</th><th>يقدر يشوف ويعدّل</th><th>الحالة</th><th>إجراءات</th></tr></thead>
          <tbody>
            {visible.map((item) => {
              const self = item.id === data.person.id;
              const name = accountDisplayName(item);
              // The signed-in owner of the demo is not a stored record.
              const stored = data.staff.some((record) => record.id === item.id);
              const editable = stored && !busy && (manager || (!self && item.role !== "owner"));
              return (
                <tr key={item.id}>
                  <td data-label="الاسم"><strong>{name}</strong>{self && <> <span className="pm-status">أنت</span></>}
                    {item.username && <><br /><small><bdi dir="ltr">{item.username}</bdi></small></>}</td>
                  <td data-label="شغله">{accountJob(item)}</td>
                  <td data-label="يقدر يشوف ويعدّل">{item.role === "owner" ? "كل حاجة" : access.filter(({ key }) => granted(item).includes(key)).map((entry) => entry.name).join("، ")}</td>
                  <td data-label="الحالة"><span className="price-center-status" data-active={item.active}>{item.active ? "شغّال" : "موقوف"}</span></td>
                  <td data-label="إجراءات">
                    <RowMenu label={`إجراءات حساب ${name}`} items={[
                      { label: manager ? "تعديل الصلاحيات" : "تعديل الاسم", disabled: !editable, onSelect: () => setPage({ mode: "edit", id: item.id }) },
                      ...(manager && !self && !isStaging()
                        ? [{ label: "كلمة مرور جديدة", disabled: busy, onSelect: () => setPage({ mode: "password", id: item.id }) }] : []),
                      ...(manager && !self && data.secondStep.includes(item.id) ? [{
                        label: "شيل الدخول بخطوتين", disabled: busy,
                        onSelect: async () => {
                          if (!(await ask({ title: `تشيل الدخول بخطوتين من حساب ${name}؟`, effect: "هيدخل بكلمة المرور بس لحد ما يشغّله تاني. اعملها لو موبايله ضاع واتأكدت إنه هو.", yes: "شيله" }))) return;
                          void action(() => api("admin/staff/second-step", { id: item.id }, "DELETE"), `حساب ${name} بقى بكلمة المرور بس.`);
                        },
                      }] : []),
                      ...(!self ? [{
                        label: item.active ? "إيقاف الحساب" : "تشغيل الحساب", danger: item.active, disabled: !editable,
                        onSelect: async () => {
                          if (item.active && !(await ask({ title: `توقف حساب ${name}؟`, effect: "مش هيقدر يدخل لحد ما تشغّله تاني.", yes: "وقّف الحساب", danger: true }))) return;
                          void action(() => api("admin/staff", { ...item, active: !item.active }, "PATCH"),
                            item.active ? `حساب ${name} اتوقف.` : `حساب ${name} رجع يشتغل.`);
                        },
                      }] : []),
                    ]} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visible.length && <p>مفيش حساب بالاسم ده.</p>}
      </section>
      {manager && people.filter((item) => item.active).length === 1 && <p className="notice">لو حد بيدخل بحسابك، اعمله حساب لوحده. ساعتها سجل النشاط هيقولك مين عمل إيه، وتقدر توقفه من غير ما تغيّر كلمة مرورك.</p>}
      {manager && <small>كل حساب بيشوف اللي سمحت بيه بس، والباقي مش بيظهرله أصلًا. وقف الحساب بيقفله في لحظتها.</small>}
    </div>
  );
}
