"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, egp, uploadFile } from "@/lib/client";
import { QuickOrder, PrintOrder } from "./sales";
import { Editor } from "./admin-editor";
import { QuoteDesk } from "./quote-desk";
import { firstLine, Options } from "./options";
import Image from "next/image";
import {
  permissions,
  statusLabels,
  type ShopConfig,
  type Staff,
  type OrderStatus,
} from "@/lib/schema";
import type { adminState } from "@/lib/admin";

type Data = Awaited<ReturnType<typeof adminState>>;
const sectionNames = {
  papers: "الورق",
  sizes: "المقاسات",
  machines: "الماكينات والتكاليف",
  finishing: "التشطيب",
  categories: "التصنيفات",
  products: "المنتجات",
  shipping: "الشحن",
  discounts: "الخصومات",
  settings: "الرئيسية والتواصل",
};
type Section = keyof typeof sectionNames;
type Tab =
  | "quotations"
  | "pos"
  | Section
  | "overview"
  | "orders"
  | "customers"
  | "reports"
  | "simulator"
  | "staff"
  | "history"
  | "audit";
const permissionNames = {
  catalog: "الخامات والتسعير",
  orders: "الطلبات والملفات",
  finance: "الماليات والإيصالات",
  staff: "الموظفين",
  settings: "المحتوى والإعدادات",
  backup: "النسخ الاحتياطي",
};
const flow: Record<OrderStatus, OrderStatus[]> = {
  new: ["design_review", "cancelled"],
  design_review: ["cancelled"],
  approved: ["production", "cancelled"],
  production: ["ready"],
  ready: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};
export function Admin({ demo }: { demo: boolean }) {
  const [data, setData] = useState<Data>();
  const [login, setLogin] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    const response = await fetch("/api/v1/admin");
    if (response.status === 401 || response.status === 403) {
      setData(undefined);
      setTab("overview");
      setLogin(true);
      return;
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    setData(result);
    setLogin(false);
  }
  useEffect(() => {
    const timer = window.setTimeout(() => {
      refresh().catch((error) => setError(error.message));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  async function action(
    operation: () => Promise<unknown>,
    message = "اتحفظت التغييرات.",
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      await refresh();
      setNotice(message);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (login)
    return (
      <main className="login panel stack">
        <Link className="wordmark" href="/">
          <Image src="/shop/logo.png" alt="مطبعتي" width={114} height={47} />
        </Link>
        <h1>أهلًا بيك في الإدارة</h1>
        <p className="muted">ادخل بحساب الموظف المسجّل للمطبعة.</p>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            action(
              () =>
                api("auth", {
                  email: form.get("email"),
                  password: form.get("password"),
                }),
              "أهلًا بيك.",
            );
          }}
        >
          <label className="field">
            {demo ? "البريد" : "اسم المستخدم أو البريد"}
            <input
              name="email"
              type="text"
              required
              dir="ltr"
              autoComplete="username"
            />
          </label>
          <label className="field">
            كلمة المرور
            <input
              name="password"
              type="password"
              required
              dir="ltr"
              autoComplete="current-password"
            />
          </label>
          <button className="button" disabled={busy}>
            دخول
          </button>
          {demo && (
            <p className="notice">
              البيئة التجريبية بتقبل بريد وهمي وأي كلمة مرور. بيانات تجريبية
              فقط.
            </p>
          )}
        </form>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </main>
    );
  if (!data)
    return (
      <main className="container section">
        <p role="status">{error || "بنفتح لوحة الإدارة…"}</p>
        {error && (
          <button
            className="button"
            onClick={() => refresh().catch((error) => setError(error.message))}
          >
            حاول تاني
          </button>
        )}
      </main>
    );
  const can = (permission: string) => data.permissions.includes(permission);
  const config = data.config as ShopConfig | undefined;
  const nav: [Tab, string][] = [["overview", "نظرة عامة"]];
  if (can("orders") || can("finance"))
    nav.push(["orders", "الطلبات"], ["customers", "العملاء"]);
  if (can("catalog"))
    nav.push(
      ...Object.entries(sectionNames)
        .filter(([key]) => key !== "settings")
        .map(([key, value]) => [key as Tab, value] as [Tab, string]),
      ["simulator", "محاكي الأسعار"],
      ["history", "سجل الأسعار"],
    );
  if (can("orders")) nav.splice(1, 0, ["pos", "طلب سريع"], ["quotations", "عروض الأسعار"]);
  if (can("settings")) nav.push(["settings", sectionNames.settings]);
  if (can("finance")) nav.push(["reports", "المبيعات والأرباح"]);
  if (can("staff")) nav.push(["staff", "الموظفين والصلاحيات"]);
  if (data.person.role === "owner") nav.push(["audit", "سجل النشاط"]);
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link href="/" className="wordmark">
          <Image src="/shop/logo.png" alt="مطبعتي" width={114} height={47} />
        </Link>
        <small>{data.person.name}</small>
        <nav aria-label="أقسام الإدارة">
          {nav.map(([key, name]) => (
            <button
              key={key}
              className={tab === key ? "active" : ""}
              onClick={() => {
                setTab(key);
                setNotice("");
                setError("");
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        <Link className="text-link" href="/" target="_blank">
          افتح المتجر ↗
        </Link>
        {can("backup") && (
          <a className="text-link" href="/api/v1/admin/backup">
            تحميل نسخة احتياطية
          </a>
        )}
        <button
          className="button secondary"
          onClick={() =>
            action(() => api("auth", undefined, "DELETE"), "تم الخروج.")
          }
        >
          تسجيل الخروج
        </button>
      </aside>
      <main className="admin-main" id="main">
        <div className="row between">
          <div>
            <div className="eyebrow">مساحة شغلك</div>
            <h1>{nav.find(([key]) => key === tab)?.[1]}</h1>
          </div>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => action(async () => undefined, "اتحدّثت البيانات.")}
          >
            تحديث البيانات
          </button>
        </div>
        {data.demo && (
          <p className="notice">
            بيئة تجربة: كل الخامات والأسعار والعملاء هنا وهميين. تسجيل الدخول
            فيها للتجربة فقط.
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        {tab === "overview" && (
          <>
            {can("orders") && <button className="button secondary" onClick={() => setTab("quotations")}>
              طلبات بانتظار التسعير · {data.quotations.filter(q => q.status === "pending").length}
            </button>}
            <div className="stats">
              <div className="panel">
                <small>الطلبات اللي تقدر تشوفها</small>
                <strong>{data.orders.length}</strong>
              </div>
              <div className="panel">
                <small>محتاج مراجعة</small>
                <strong>
                  {
                    data.orders.filter((order) =>
                      ["new", "design_review"].includes(order.status),
                    ).length
                  }
                </strong>
              </div>
              {data.report && (
                <div className="panel">
                  <small>مبيعات الطلبات المسلّمة بدون شحن</small>
                  <strong>{egp(data.report.revenue)}</strong>
                </div>
              )}
            </div>
            <section className="panel stack">
              <h2>من الخامة للمطبوع.</h2>
              <p>
                عدّل سعر الورق أو تكلفة الماكينة، والمنتجات المرتبطة بيها تتسعّر
                من جديد فورًا. الطلبات القديمة بتحتفظ بحسابها وقت التأكيد.
              </p>
              <p>
                راجع محاكي الأسعار قبل اعتماد الأسعار أو تشغيل الطلبات الحقيقية.
              </p>
              <Link className="text-link" href="/guide">
                شوف دليل تجهيز ملفات الطباعة ↖
              </Link>
            </section>
          </>
        )}
        {Object.hasOwn(sectionNames, tab) && config && (
          <ResourceEditor
            key={`${tab}-${data.version}`}
            section={tab as Section}
            config={config}
            version={data.version}
            busy={busy}
            action={action}
          />
        )}
        {tab === "simulator" && config && <Simulator config={config} />}
        {tab === "orders" && <Orders data={data} action={action} busy={busy} />}
        {tab === "quotations" && <QuoteDesk quotes={data.quotations} refresh={refresh} />}
        {tab === "pos" && data.salesCatalog && (
          <QuickOrder catalog={data.salesCatalog} refresh={refresh} />
        )}
        {tab === "customers" && <Customers orders={data.orders} />}
        {tab === "reports" && data.report && (
          <section className="panel stack">
            <p>
              الأرقام لكل الفترة. المبيعات والأرباح محسوبة للطلبات المسلّمة بس؛
              الشحن متفصل، والخصومات متخصمة. ده تقرير تشغيل، مش إقرار ضريبي.
            </p>
            <div className="stats">
              {Object.entries({
                "طلبات مفتوحة ومسلّمة": String(data.report.orders),
                "طلبات مسلّمة": String(data.report.delivered),
                "طلبات محجوزة بالشحن": egp(data.report.booked),
                "مبيعات مسلّمة": egp(data.report.revenue),
                "تكلفة إنتاج مسلّمة": egp(data.report.cost),
                "ربح بعد الخصم": egp(data.report.profit),
                "شحن الطلبات المسلّمة": egp(data.report.shipping),
                "خصومات المسلّم": egp(data.report.discounts),
              }).map(([name, value]) => (
                <div className="panel" key={name}>
                  <small>{name}</small>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          </section>
        )}
        {tab === "staff" && (
          <StaffEditor data={data} busy={busy} action={action} />
        )}
        {tab === "history" && (
          <section className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الوقت</th>
                  <th>الموظف</th>
                  <th>الأقسام المتغيّرة</th>
                </tr>
              </thead>
              <tbody>
                {data.priceHistory.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.date).toLocaleString("ar-EG")}</td>
                    <td>{item.actor}</td>
                    <td>
                      {item.changed.map((key) => sectionNames[key]).join("، ")}
                      {item.changes.map((change, i) => (
                        <p key={i}>
                          {change.name} · {change.from} ← {change.to}
                        </p>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.priceHistory.length && <p>لسه مفيش تعديلات أسعار.</p>}
          </section>
        )}
        {tab === "audit" && (
          <section className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الوقت</th>
                  <th>المستخدم</th>
                  <th>العملية</th>
                  <th>التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {data.audit.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.date).toLocaleString("ar-EG")}</td>
                    <td>{item.actor}</td>
                    <td dir="ltr">{item.action}</td>
                    <td>{item.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  );
}
type Action = (
  operation: () => Promise<unknown>,
  message?: string,
) => Promise<void>;
function ResourceEditor({
  section,
  config,
  version,
  busy,
  action,
}: {
  section: Section;
  config: ShopConfig;
  version: string;
  busy: boolean;
  action: Action;
}) {
  const [value, setValue] = useState<unknown>(structuredClone(config[section]));
  const [selected, setSelected] = useState(0);
  const [percent, setPercent] = useState(5);
  const [file, setFile] = useState<File>();
  const [validating, setValidating] = useState(false);
  const [preview, setPreview] = useState<{ value: unknown; rows: number }>();
  const [importError, setImportError] = useState("");
  const records = Array.isArray(value)
    ? (value as Record<string, unknown>[])
    : null;
  const record = records ? records[selected] : value;
  function append() {
    const templates: Record<string, Record<string, unknown>> = {
      papers: {
        id: "",
        name: "",
        unit: "sheet",
        pricePerUnit: "",
        gsm: 0,
        sizeCm: "",
        sheetsPerReam: 500,
      },
      sizes: { id: "", name: "", width: 0, height: 0 },
      machines: {
        id: "",
        name: "",
        sheetW: 0,
        sheetH: 0,
        clickCostPerSheet: "",
        setupCost: "",
        setupSheets: 0,
        runWastePct: 0,
        finishingWastePct: 0,
      },
    };
    const template =
      records?.[0] ||
      templates[section] ||
      (section === "finishing"
        ? {
            id: "new-finishing",
            name: "تشطيب جديد",
            basis: "per-sheet",
            price: "0",
            setupCost: "0",
            minCharge: "0",
          }
        : {
            code: "WELCOME",
            percent: 5,
            minimum: "100",
            expires: new Date(Date.now() + 86400000 * 30).toISOString(),
            active: false,
          });
    const next = structuredClone(template);
    if ("id" in next) next.id = `new-${crypto.randomUUID().slice(0, 8)}`;
    if ("name" in next) next.name = "صنف جديد";
    if ("slug" in next)
      Object.assign(next, {
        slug: next.id,
        active: false,
        image: "",
        inquiries: false,
        packs: [],
        listed: false,
        otherCategories: [],
        machineId: config.machines[0]?.id || "",
        sizeIds: [],
        paperIds: [],
        finishingIds: [],
      });
    if ("code" in next)
      next.code = `NEW-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    setValue([...(records || []), next]);
    setSelected(records?.length || 0);
  }
  async function previewImport() {
    if (!file || validating || busy) return;
    setValidating(true);
    setPreview(undefined);
    setImportError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("section", section);
      form.set("version", version);
      setPreview(await api("admin/excel", form));
    } catch (error) {
      setImportError((error as Error).message);
    } finally {
      setValidating(false);
    }
  }
  return (
    <section className="stack">
      <div className="panel stack">
        <div className="row between">
          <p>
            الأسعار بالجنيه، وأبعاد الطباعة بالملّي. حفظ القسم بيحدّث المنتجات
            المرتبطة بيه.
          </p>
          {records && (
            <button className="button secondary" onClick={append}>
              إضافة صنف
            </button>
          )}
        </div>
        {records && (
          <label className="field">
            اختار الصنف
            <select
              value={selected}
              onChange={(event) => setSelected(Number(event.target.value))}
            >
              {records.map((item, index) => (
                <option key={index} value={index}>
                  {String(item.name || item.code)} · {String(item.id || "")}
                </option>
              ))}
            </select>
          </label>
        )}
        {record ? (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              action(() => api("admin", { section, value, version }, "PATCH"));
            }}
          >
            <Editor
              key={selected}
              config={config}
              value={record}
              onChange={(next) =>
                setValue(
                  records
                    ? records.map((item, index) =>
                        index === selected ? next : item,
                      )
                    : next,
                )
              }
            />
            <button className="button" disabled={busy}>
              حفظ {sectionNames[section]}
            </button>
          </form>
        ) : (
          <p>القسم فاضي. اضغط إضافة صنف.</p>
        )}
      </div>
      {section === "papers" && (
        <form
          className="panel row"
          onSubmit={(event) => {
            event.preventDefault();
            action(
              () => api("admin", { percent, version }),
              "اتعدّلت أسعار كل الورق.",
            );
          }}
        >
          <label className="field">
            تعديل جماعي لكل أسعار الورق %
            <input
              type="number"
              min="-90"
              max="500"
              value={percent}
              onChange={(event) => setPercent(Number(event.target.value))}
            />
          </label>
          <button className="button secondary" disabled={busy}>
            تطبيق نسبة التعديل
          </button>
        </form>
      )}
      {section !== "settings" && (
        <div className="panel stack">
          <h2>نقل البيانات بـ Excel</h2>
          <p>
            حمّل الملف، عدّل ورقة {section}، وارفعه للمراجعة. الورق فيه أسعار
            نصية عشان دقة الكسور؛ سيب شكل الأعمدة زي ما هو. الاستيراد بيستبدل
            بيانات القسم بالكامل بعد الضغط على اعتماد.
          </p>
          <a className="text-link" href="/api/v1/admin/excel">
            تحميل ملف Excel الحالي ↙
          </a>
          <label className="field">
            ملف Excel
            <input
              type="file"
              accept=".xlsx"
              disabled={validating || busy}
              onChange={(event) => {
                setFile(event.target.files?.[0]);
                setPreview(undefined);
                setImportError("");
              }}
            />
          </label>
          <button
            className="button secondary"
            disabled={!file || busy || validating}
            onClick={previewImport}
          >
            {validating ? "جاري مراجعة الملف…" : "مراجعة الاستيراد"}
          </button>
          {importError && (
            <p className="error" role="alert">
              {importError}
            </p>
          )}
          {preview && (
            <div className="stack">
              <p className="notice">
                <bdi>{file?.name}</bdi> · {preview.rows} صف. راجع القيم قبل الاعتماد.
              </p>
              <pre className="json-preview" dir="ltr">
                {JSON.stringify(preview.value, null, 2)}
              </pre>
              <button
                className="button"
                disabled={busy}
                onClick={() =>
                  action(
                    () =>
                      api(
                        "admin",
                        { section, value: preview.value, version },
                        "PATCH",
                      ),
                    "اتحفظت بيانات الاستيراد.",
                  )
                }
              >
                اعتماد بيانات الاستيراد
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
function Simulator({ config }: { config: ShopConfig }) {
  const [productId, setProduct] = useState(config.products[0].id);
  const product = config.products.find((item) => item.id === productId)!;
  const [extras, setExtras] = useState(() => firstLine(product));
  const [quantity, setQuantity] = useState(product.quantities[0]);
  const [paperId, setPaper] = useState(product.paperIds[0]);
  const [sizeId, setSize] = useState(product.sizeIds[0]);
  const [sides, setSides] = useState(product.sides[0]);
  const [finishingIds, setFinishing] = useState<string[]>([]);
  const [result, setResult] = useState<{
    cost: string;
    price: string;
    profit: string;
    snapshot: unknown;
  }>();
  const [error, setError] = useState("");
  return (
    <form
      className="panel stack"
      onChange={() => setResult(undefined)}
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        try {
          setResult(
            await api(
              "admin/simulate",
              product.listed
                ? extras
                : {
                    ...extras,
                    productId,
                    quantity,
                    paperId,
                    sizeId,
                    sides,
                    finishingIds,
                  },
            ),
          );
        } catch (error) {
          setError((error as Error).message);
        }
      }}
    >
      <label className="field">
        المنتج
        <select
          value={productId}
          onChange={(event) => {
            const next = config.products.find(
              (item) => item.id === event.target.value,
            )!;
            setProduct(next.id);
            setExtras(firstLine(next));
            setPaper(next.paperIds[0]);
            setSize(next.sizeIds[0]);
            setSides(next.sides[0]);
            setQuantity(next.quantities[0]);
            setFinishing([]);
            setResult(undefined);
          }}
        >
          {config.products.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <Options product={product} line={extras} change={setExtras} />
      {!product.listed && (
        <>
          <div className="editor-grid">
            <label className="field">
              الورق
              <select
                value={paperId}
                onChange={(event) => setPaper(event.target.value)}
              >
                {config.papers
                  .filter((item) => product.paperIds.includes(item.id))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              المقاس
              <select
                value={sizeId}
                onChange={(event) => setSize(event.target.value)}
              >
                {config.sizes
                  .filter((item) => product.sizeIds.includes(item.id))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              الأوجه
              <select
                value={sides}
                onChange={(event) =>
                  setSides(Number(event.target.value) as 1 | 2)
                }
              >
                {product.sides.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              الكمية
              <select
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
              >
                {product.quantities.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset>
            <legend>التشطيب</legend>
            {config.finishing
              .filter((item) => product.finishingIds.includes(item.id))
              .map((item) => (
                <label className="row" key={item.id}>
                  <input
                    type="checkbox"
                    checked={finishingIds.includes(item.id)}
                    onChange={(event) =>
                      setFinishing(
                        event.target.checked
                          ? [...finishingIds, item.id]
                          : finishingIds.filter((value) => value !== item.id),
                      )
                    }
                  />
                  {item.name}
                </label>
              ))}
          </fieldset>
        </>
      )}
      <button className="button">احسب التكلفة والربح</button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {result && (
        <>
          <div className="stats">
            {[
              ["تكلفة الإنتاج", result.cost],
              ["سعر البيع", result.price],
              ["الربح قبل الشحن", result.profit],
            ].map(([name, amount]) => (
              <div className="panel" key={name}>
                <small>{name}</small>
                <strong>{egp(amount)}</strong>
              </div>
            ))}
          </div>
          <details>
            <summary>تفاصيل حساب Print Calc</summary>
            <pre className="json-preview" dir="ltr">
              {JSON.stringify(result.snapshot, null, 2)}
            </pre>
          </details>
        </>
      )}
    </form>
  );
}
function Orders({
  data,
  action,
  busy,
}: {
  data: Data;
  action: Action;
  busy: boolean;
}) {
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string>();
  const matches = data.orders.filter(
    (item) =>
      (!filter || item.status === filter) &&
      `${item.number} ${item.customer.name} ${item.customer.phone}`.includes(search),
  );
  const order = matches.find((item) => item.id === selected);
  if (selected && !order) setSelected(undefined);
  return (
    <div className="stack">
      <div className="panel row">
        <label className="field">
          بحث بالطلب أو العميل
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="field">
          الحالة
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="">كل الحالات</option>
            {Object.entries(statusLabels).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="panel table-wrap">
        <table>
          <thead>
            <tr>
              <th>الطلب</th>
              <th>العميل</th>
              <th>الحالة</th>
              <th>الإجمالي</th>
              <th>التاريخ</th>
            </tr>
          </thead>
          <tbody>
            {matches
              .slice()
              .reverse()
              .map((item) => (
                <tr key={item.id}>
                  <td>
                    <button
                      className="text-link"
                      onClick={() => setSelected(item.id)}
                    >
                      {item.number}
                    </button>
                  </td>
                  <td>{item.customer.name}</td>
                  <td>{statusLabels[item.status]}</td>
                  <td>{egp(item.total)}</td>
                  <td>
                    {new Date(item.createdAt).toLocaleDateString("ar-EG")}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {!data.orders.length && <p>لسه مفيش طلبات.</p>}
        {!!data.orders.length && !matches.length && (
          <p role="status">مفيش طلبات مطابقة. غيّر البحث أو الحالة.</p>
        )}
      </div>
      {order && (
        <section className="panel stack invoice">
          <div className="row between">
            <h2 dir="ltr">{order.number}</h2>
            <PrintOrder order={order} />
          </div>
          <p>
            {order.customer.name} ·{" "}
            <span dir="ltr">{order.customer.phone}</span>
            <br />
            {order.customer.address} · {order.shippingName}
          </p>
          {order.lines.map((line, index) => (
            <div key={index}>
              <strong>
                {line.productName} · {line.quantity} قطعة · {egp(line.price)}
              </strong>
              <p>{line.options}</p>
              {line.input.artworkNote && <p className="notice">ملاحظة التصميم — {line.input.artworkNote}</p>}
              {line.input.uploadId && data.permissions.includes("orders") && (
                <a
                  href={`/api/v1/admin/files/${line.input.uploadId}`}
                  className="text-link"
                >
                  تحميل التصميم {index + 1} ↙
                </a>
              )}
            </div>
          ))}
          <p>
            الطباعة {egp(order.subtotal)} · الخصم {egp(order.discount)} · الشحن{" "}
            {egp(order.shipping)}
          </p>
          <strong>الإجمالي {egp(order.total)}</strong>
          <p>
            الدفع:{" "}
            {order.payment === "cod"
              ? "عند الاستلام"
              : order.payment === "paymob"
                ? order.paymentVerified
                  ? "باي موب مؤكد"
                  : "باي موب غير مؤكد"
                : order.paymentVerified
                  ? "تحويل تمت مراجعته"
                  : "تحويل في انتظار المراجعة"}
          </p>
          {data.permissions.includes("orders") && (
            <>
              {order.proof && (
                <>
                  <a
                    className="text-link"
                    href={`/api/v1/admin/files/${order.proof.id}`}
                  >
                    تحميل آخر نسخة للمراجعة
                  </a>
                  <p className="notice">
                    {order.proof.feedback ||
                      (order.proof.approvedAt
                        ? "العميل اعتمد النسخة النهائية"
                        : "في انتظار موافقة العميل من صفحة التتبّع")}
                  </p>
                </>
              )}
              {order.status === "design_review" && (
                <ProofUpload
                  key={order.id}
                  id={order.id}
                  action={action}
                  busy={busy}
                />
              )}
            </>
          )}
          {order.receiptId && data.permissions.includes("finance") && (
            <>
              <a
                className="text-link"
                href={`/api/v1/admin/files/${order.receiptId}`}
              >
                تحميل إيصال التحويل ↙
              </a>
              {!order.paymentVerified && (
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() =>
                    action(() =>
                      api(
                        "admin/orders",
                        { id: order.id, verifyPayment: true },
                        "PATCH",
                      ),
                    )
                  }
                >
                  اعتماد التحويل بعد مراجعة الإيصال
                </button>
              )}
            </>
          )}
          {data.permissions.includes("orders") && (
            <div className="row">
              {flow[order.status].map((status) => (
                <button
                  className="button secondary"
                  disabled={busy}
                  key={status}
                  onClick={() =>
                    action(() =>
                      api("admin/orders", { id: order.id, status }, "PATCH"),
                    )
                  }
                >
                  {statusLabels[status]}
                </button>
              ))}
            </div>
          )}
          <ol className="timeline">
            {order.history.map((item, index) => (
              <li key={index}>
                {statusLabels[item.status]} ·{" "}
                {new Date(item.date).toLocaleString("ar-EG")}
              </li>
            ))}
          </ol>
          <small>
            بيان طلب تجاري. إصدار فاتورة ضريبية إلكترونية محتاج بيانات التسجيل
            والتكامل المعتمد.
          </small>
        </section>
      )}
    </div>
  );
}
function ProofUpload({
  id,
  action,
  busy,
}: {
  id: string;
  action: Action;
  busy: boolean;
}) {
  const [progress, setProgress] = useState(0);
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const file = new FormData(form).get("file");
        if (file instanceof File)
          action(async () => {
            setProgress(0);
            const proof = await uploadFile(file, "proof", setProgress);
            await api("admin/orders", { id, proofId: proof.id }, "PATCH");
            form.reset();
          }, "المعاينة متاحة للعميل من صفحة التتبّع.");
      }}
    >
      <label className="field">
        نسخة المراجعة لكل بنود الطلب
        <input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg" />
      </label>
      {busy && <progress max={100} value={progress} />}
      <button className="button" disabled={busy}>
        نشر المعاينة للعميل
      </button>
    </form>
  );
}
function Customers({ orders }: { orders: Data["orders"] }) {
  const customers = new Map<
    string,
    { name: string; phone: string; count: number }
  >();
  orders.forEach((order) => {
    const previous = customers.get(order.customer.phone);
    customers.set(order.customer.phone, {
      name: order.customer.name,
      phone: order.customer.phone,
      count: (previous?.count || 0) + 1,
    });
  });
  return (
    <section className="panel table-wrap">
      <table>
        <thead>
          <tr>
            <th>العميل</th>
            <th>الموبايل</th>
            <th>عدد الطلبات</th>
          </tr>
        </thead>
        <tbody>
          {[...customers.values()].map((customer) => (
            <tr key={customer.phone}>
              <td>{customer.name}</td>
              <td dir="ltr">{customer.phone}</td>
              <td>{customer.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
function StaffEditor({
  data,
  action,
  busy,
}: {
  data: Data;
  action: Action;
  busy: boolean;
}) {
  return (
    <div className="stack">
      <form
        className="panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          action(async () => {
            await api("admin/staff", Object.fromEntries(values));
            form.reset();
          });
        }}
      >
        <h2>إضافة موظف</h2>
        <label className="field">
          الاسم
          <input name="name" required />
        </label>
        <label className="field">
          البريد
          <input name="email" type="email" required dir="ltr" />
        </label>
        <label className="field">
          كلمة مرور مؤقتة (١٢ حرف على الأقل)
          <input
            name="password"
            type="password"
            minLength={12}
            required
            autoComplete="new-password"
          />
        </label>
        <label className="field">
          الدور
          <select name="role">
            <option value="sales">مبيعات</option>
            <option value="accountant">محاسب</option>
            <option value="owner">مالك</option>
          </select>
        </label>
        <button disabled={busy} className="button">
          إنشاء حساب الموظف
        </button>
        <small>سلّم بيانات الدخول للموظف بنفسك. النظام مش بيبعت رسائل.</small>
      </form>
      {data.staff.map((person) => (
        <Person
          key={`${person.id}-${JSON.stringify(person)}`}
          person={person}
          busy={busy}
          action={action}
        />
      ))}
    </div>
  );
}
function Person({
  person,
  busy,
  action,
}: {
  person: Staff;
  busy: boolean;
  action: Action;
}) {
  const [value, setValue] = useState(person);
  return (
    <form
      className="panel stack"
      onSubmit={(event) => {
        event.preventDefault();
        action(() => api("admin/staff", value, "PATCH"));
      }}
    >
      <h3>{person.name}</h3>
      <label className="field">
        الدور
        <select
          value={value.role}
          onChange={(event) =>
            setValue({ ...value, role: event.target.value as Staff["role"] })
          }
        >
          <option value="owner">مالك</option>
          <option value="accountant">محاسب</option>
          <option value="sales">مبيعات</option>
        </select>
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={value.active}
          onChange={(event) =>
            setValue({ ...value, active: event.target.checked })
          }
        />
        الحساب نشط
      </label>
      <p>
        من غير اختيارات: صلاحيات الدور الافتراضية. الاختيارات بتستبدل الافتراضي؛
        المالك عنده كل الصلاحيات.
      </p>
      {permissions.map((permission) => (
        <label className="row" key={permission}>
          <input
            type="checkbox"
            checked={value.permissions.includes(permission)}
            onChange={(event) =>
              setValue({
                ...value,
                permissions: event.target.checked
                  ? [...value.permissions, permission]
                  : value.permissions.filter((item) => item !== permission),
              })
            }
          />
          {permissionNames[permission]}
        </label>
      ))}
      <button className="button secondary" disabled={busy}>
        حفظ الصلاحيات
      </button>
    </form>
  );
}
