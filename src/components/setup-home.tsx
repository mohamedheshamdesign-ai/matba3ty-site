"use client";

// The settings page: every set-up section on one screen, each with a line
// that says what it is for, instead of a long side list of bare names.
import {
  Bell, ChevronLeft, ShieldCheck, FileSpreadsheet, History, Layers, Megaphone, MessageCircle, Printer,
  Ruler, ScrollText, Sparkles, Store, TicketPercent, Truck, Users,
} from "lucide-react";
import { counted } from "@/lib/client";
import type { ShopConfig } from "@/lib/schema";
import { AdminLink } from "./admin-link";

export type SetupSection =
  | "settings" | "shipping" | "discounts" | "staff" | "storefront"
  | "papers" | "finishing" | "sizes" | "machines" | "priceTables" | "ads" | "alerts" | "history" | "audit" | "security";

type Row = { key: SetupSection; name: string; hint: string; icon: typeof Store; count?: (config: ShopConfig) => string };
const groups: { title: string; note?: string; rows: Row[] }[] = [
  {
    title: "المتجر",
    rows: [
      { key: "settings", name: "بيانات المتجر", hint: "اسم المطبعة، سياسة الطلبات، وأقل طلب", icon: Store },
      { key: "storefront", name: "رقم واتساب والتواصل", hint: "موجودين في «شكل المتجر»، آخر جزء في الصفحة", icon: MessageCircle },
      { key: "shipping", name: "الشحن", hint: "كل محافظة ورسوم شحنها", icon: Truck, count: (config) => counted(config.shipping.filter((zone) => zone.enabled).length, "محافظة واحدة", "محافظتين", "محافظات", "محافظة") },
      { key: "discounts", name: "أكواد الخصم", hint: "كود، نسبة، وآخر يوم", icon: TicketPercent, count: (config) => `${config.discounts.filter((item) => item.active).length} شغّال` },
      { key: "ads", name: "الإعلانات والتتبّع", hint: "أرقام فيسبوك وجوجل وتيك توك، وكل إعلان جاب كام طلب", icon: Megaphone },
      { key: "alerts", name: "التنبيهات", hint: "رسالة على تليجرام أو البريد أول ما ييجي طلب", icon: Bell },
      { key: "staff", name: "حسابات الموظفين", hint: "مين يدخل الداشبورد، وكل واحد يشوف إيه", icon: Users },
      { key: "security", name: "حسابي وأمانه", hint: "الدخول بخطوتين، والأجهزة اللي فاتحة حسابك", icon: ShieldCheck },
    ],
  },
  {
    title: "حساب تكلفة الطباعة",
    note: "محتاجها بس لو عايز السعر يتحسب لوحده. تقدر تسيبها وتكتب السعر بنفسك في صفحة كل منتج.",
    rows: [
      { key: "papers", name: "الورق", hint: "الأنواع وسعر شراء كل نوع", icon: Layers, count: (config) => counted(config.papers.length, "نوع واحد", "نوعين", "أنواع", "نوع") },
      { key: "finishing", name: "التشطيب", hint: "سيلوفان وقص ولزق، وتكلفة كل واحدة", icon: Sparkles, count: (config) => counted(config.finishing.length, "عملية واحدة", "عمليتين", "عمليات", "عملية") },
      { key: "sizes", name: "مقاسات الطباعة", hint: "المقاسات اللي الحساب بيشتغل عليها", icon: Ruler, count: (config) => counted(config.sizes.length, "مقاس واحد", "مقاسين", "مقاسات", "مقاس") },
      { key: "machines", name: "الماكينات", hint: "تكلفة الضغطة والتجهيز", icon: Printer, count: (config) => counted(config.machines.length, "ماكينة واحدة", "ماكينتين", "ماكينات", "ماكينة") },
      { key: "priceTables", name: "أسعار ملف الإكسل", hint: "جداول الأسعار اللي جت من ملفك", icon: FileSpreadsheet, count: (config) => counted(config.priceTables.length, "جدول واحد", "جدولين", "جداول", "جدول") },
    ],
  },
  {
    title: "مين غيّر إيه",
    rows: [
      { key: "history", name: "تغييرات الأسعار", hint: "السعر القديم والجديد ومين غيّره", icon: History },
      { key: "audit", name: "سجل النشاط", hint: "كل اللي حصل في الداشبورد بالوقت", icon: ScrollText },
    ],
  },
];

/** What each settings page is for, so search finds it by that too. */
export const setupHints: Partial<Record<string, string>> = {
  ...Object.fromEntries(groups.flatMap(({ rows }) => rows.map(({ key, hint }) => [key, hint]))),
  security: "كلمة المرور (الباسورد)، والدخول بخطوتين، والأجهزة",
  money: "فلوس وصلت، مصاريف، ومكسب الشهر",
  stock: "خامات وورق، والناقص منها",
  reports: "مبيعات وفلوس كل فترة",
  customers: "كل عميل وطلباته، واللي عليه فلوس",
  production: "شغل المطبعة، وكل طلب واقف فين",
};

export function SetupHome({ config, allowed, open }: {
  config?: ShopConfig;
  allowed: (section: SetupSection) => boolean;
  open: (section: SetupSection) => void;
}) {
  return (
    <div className="setup-home">
      {groups.map(({ title, note, rows }) => {
        const visible = rows.filter((row) => allowed(row.key));
        if (!visible.length) return null;
        return (
          <section key={title} aria-label={title}>
            <h2>{title}</h2>
            {note && <p className="muted">{note}</p>}
            <div className="setup-rows">
              {visible.map(({ key, name, hint, icon: Icon, count }) => (
                <AdminLink key={key} data-section={key} to={{ tab: key }} go={() => open(key)}>
                  <Icon size={20} strokeWidth={1.8} aria-hidden />
                  <span><strong>{name}</strong><small>{hint}</small></span>
                  {config && count && <em>{count(config)}</em>}
                  <ChevronLeft size={18} aria-hidden />
                </AdminLink>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
