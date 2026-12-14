"use client";
import { useState } from "react";
import { api, egp, uploadFile } from "@/lib/client";
import type { PublicCatalog } from "@/lib/pricing";
import type { orderView } from "@/lib/admin";
import type { LineInput } from "@/lib/schema";
import { firstLine as initial, Options } from "./options";
import { statusLabels } from "@/lib/schema";

export function PrintOrder({ order }: { order: ReturnType<typeof orderView> }) {
  const [kind, setKind] = useState("invoice");
  const job = kind === "job";
  return (
    <div className="row">
      <select
        aria-label="المستند"
        value={kind}
        onChange={(e) => setKind(e.target.value)}
      >
        <option value="invoice">فاتورة تجارية</option>
        <option value="job">أمر تشغيل</option>
        <option value="quote">عرض سعر</option>
      </select>
      <button className="button secondary" onClick={() => window.print()}>
        طباعة
      </button>
      <article className="print-sheet" dir="rtl">
        <h1>
          مطبعتي ·{" "}
          {job
            ? "أمر تشغيل"
            : kind === "quote"
              ? "عرض سعر"
              : "فاتورة تجارية غير ضريبية"}
        </h1>
        <p>
          {order.number} ·{" "}
          {new Date(order.createdAt).toLocaleDateString("ar-EG")}
        </p>
        {job ? (
          <p>
            {statusLabels[order.status]} ·{" "}
            {order.proof?.approvedAt
              ? `اعتماد النسخة ${order.proof.id}`
              : "النسخة غير معتمدة"}
          </p>
        ) : (
          <p>
            {order.customer.name} · {order.customer.phone} ·{" "}
            {order.shippingName} · {order.customer.address}
          </p>
        )}
        <table>
          <thead>
            <tr>
              <th>المنتج</th>
              <th>المواصفات</th>
              <th>الكمية</th>
              <th>{job ? "ملف الطباعة" : "المبلغ"}</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line, i) => (
              <tr key={i}>
                <td>{line.productName}</td>
                <td>{line.options}{job && line.input.artworkNote && <p>{line.input.artworkNote}</p>}</td>
                <td>{line.quantity}</td>
                <td>{job ? line.input.uploadId : egp(line.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!job && (
          <>
            <p>
              الطباعة {egp(order.subtotal)} · الخصم {egp(order.discount)} ·
              الشحن {egp(order.shipping)}
            </p>
            <strong>الإجمالي {egp(order.total)}</strong>
            {kind === "invoice" && (
              <p>
                {order.payment === "cod"
                  ? "الدفع عند الاستلام"
                  : order.paymentVerified
                    ? "تم تأكيد التحويل"
                    : "قيد المراجعة"}
              </p>
            )}
          </>
        )}
      </article>
    </div>
  );
}

type SaleLine = { line: LineInput; description: string; price: string };
export function QuickOrder({
  catalog,
  refresh,
}: {
  catalog: PublicCatalog;
  refresh: () => Promise<void>;
}) {
  const [line, setLine] = useState<LineInput | undefined>(
    () => catalog.products[0] && initial(catalog.products[0]),
  );
  const product = catalog.products.find((item) => item.id === line?.productId);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [total, setTotal] = useState("");
  const [ticket, setTicket] = useState<{ number: string; token?: string }>();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [progress, setProgress] = useState(0);
  async function run(fn: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      setTotal("");
    } finally {
      setBusy(false);
    }
  }
  if (ticket)
    return (
      <section className="panel stack">
        <h2>تم تسجيل الطلب {ticket.number}</h2>
        <p>سلّم العميل رمز التتبّع الخاص لاعتماد التصميم</p>
        <code className="token" dir="ltr">
          {ticket.token}
        </code>
        <button
          className="button"
          onClick={() => {
            setTicket(undefined);
            setKey(crypto.randomUUID());
            setLines([]);
            setTotal("");
          }}
        >
          طلب جديد
        </button>
      </section>
    );
  if (!product || !line || !catalog.shipping.length)
    return <p>فعّل المنتجات ومناطق الشحن أولاً.</p>;
  return (
    <div className="grid two">
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const file = new FormData(form).get("design");
          if (file instanceof File)
            run(async () => {
              const quote = await api<{ price: string; options: string }>(
                "quote",
                line,
              );
              setProgress(0);
              const { id } = await uploadFile(file, "design", setProgress);
              setLines([
                ...lines,
                {
                  line: { ...line, uploadId: id },
                  price: quote.price,
                  description: `${product.name} · ${line.quantity} · ${quote.options}`,
                },
              ]);
              setTotal("");
              form.reset();
            });
        }}
      >
        <div className="row">
          {catalog.products.map((p) => (
            <button
              key={p.id}
              className={`button ${p === product ? "" : "secondary"}`}
              type="button"
              onClick={() => setLine(initial(p))}
            >
              {p.name}
            </button>
          ))}
        </div>
        <Options line={line} product={product} change={setLine} />
        {!product.listed && (
          <>
            <label className="field">
              المقاس
              <select
                value={line.sizeId}
                onChange={(e) => setLine({ ...line, sizeId: e.target.value })}
              >
                {catalog.sizes
                  .filter((x) => product.sizeIds.includes(x.id))
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              الورق
              <select
                value={line.paperId}
                onChange={(e) => setLine({ ...line, paperId: e.target.value })}
              >
                {catalog.papers
                  .filter((x) => product.paperIds.includes(x.id))
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              الكمية
              <select
                value={line.quantity}
                onChange={(e) =>
                  setLine({ ...line, quantity: Number(e.target.value) })
                }
              >
                {product.quantities.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </label>
            <label className="field">
              عدد الأوجه
              <select
                value={line.sides}
                onChange={(e) =>
                  setLine({ ...line, sides: Number(e.target.value) as 1 | 2 })
                }
              >
                {product.sides.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {catalog.finishing
              .filter((x) => product.finishingIds.includes(x.id))
              .map((x) => (
                <label key={x.id}>
                  <input
                    type="checkbox"
                    checked={line.finishingIds.includes(x.id)}
                    onChange={(e) =>
                      setLine({
                        ...line,
                        finishingIds: e.target.checked
                          ? [...line.finishingIds, x.id]
                          : line.finishingIds.filter((id) => id !== x.id),
                      })
                    }
                  />{" "}
                  {x.name}
                </label>
              ))}
          </>
        )}
        <label>
          ملف التصميم
          <input
            name="design"
            type="file"
            required
            accept=".pdf,.ai,.psd,.png,.jpg,.jpeg"
          />
        </label>
        {busy && <progress value={progress} max={100} />}
        <button
          className="button secondary"
          disabled={busy || lines.length >= 20}
        >
          أضف للطلب
        </button>
      </form>
      <form
        className="panel stack"
        onChange={() => setTotal("")}
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const input = {
            lines: lines.map((x) => x.line),
            customer: {
              name: values.get("name"),
              phone: values.get("phone"),
              email: "",
              address: values.get("address"),
            },
            shippingId: values.get("shipping"),
            payment: "cod",
            idempotencyKey: key,
          };
          run(async () => {
            if (!total)
              setTotal(
                (await api<{ total: string }>("orders/preview", input)).total,
              );
            else {
              setTicket(
                await api("admin/orders", { ...input, expectedTotal: total }),
              );
              await refresh();
            }
          });
        }}
      >
        <h2>الدفع عند الاستلام</h2>
        {!lines.length && <p>اختار المنتج وأضف التصميم.</p>}
        {lines.map((x, i) => (
          <div key={x.line.uploadId}>
            {x.description} · {egp(x.price)}{" "}
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setLines(lines.filter((_, j) => j !== i));
                setTotal("");
              }}
            >
              إزالة
            </button>
          </div>
        ))}
        <label>
          اسم العميل
          <input name="name" required />
        </label>
        <label>
          الموبايل
          <input name="phone" required type="tel" />
        </label>
        <label>
          المحافظة
          <select name="shipping">
            {catalog.shipping.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {egp(s.fee)}
              </option>
            ))}
          </select>
        </label>
        <label>
          العنوان
          <input name="address" minLength={10} required />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="button" disabled={busy || !lines.length}>
          {total ? `تأكيد الطلب ${egp(total)}` : "راجع الإجمالي"}
        </button>
      </form>
    </div>
  );
}
