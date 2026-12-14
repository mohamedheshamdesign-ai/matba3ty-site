"use client";
import { useState } from "react";
import type { staffView } from "@/lib/quotations";
import { api, egp } from "@/lib/client";
import { QuoteSummary, quoteLabels, quoteMessage } from "./quote-summary";

function piastres(value: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function OfferForm({
  quote,
  busy,
  publish,
}: {
  quote: ReturnType<typeof staffView>;
  busy: boolean;
  publish: (total: string, message: string) => Promise<void>;
}) {
  const [total, setTotal] = useState("");
  const [terms, setTerms] = useState("");
  const [explain, setExplain] = useState(false);
  const [amounts, setAmounts] = useState<string[]>(() =>
    Array(quote.items.length + 1).fill(""),
  );
  const parts = amounts.map(piastres);
  const complete = parts.every((value) => value !== undefined);
  const sum = complete ? parts.reduce((a, b) => a + b, 0) : undefined;
  const delivered = piastres(total);
  const difference =
    sum !== undefined && delivered !== undefined ? sum - delivered : undefined;
  const breakdown =
    explain && complete
      ? parts
          .map((value, index) => {
            const item = quote.items[index];
            const label = item
              ? `البند ${index + 1} (الكمية ${item.quantity})`
              : "التسليم";
            return `${label} — ${egp(value / 100)}`;
          })
          .join("\n")
      : "";
  const message = [terms.trim(), breakdown].filter(Boolean).join("\n\n");
  const invalid = message.length > 1000 || (explain && difference !== 0);
  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!busy && !invalid && terms.trim().length >= 3)
          await publish(total, message);
      }}
    >
      <label>
        الإجمالي النهائي شامل التسليم بالجنيه
        <input
          name="total"
          type="number"
          min="0.01"
          max="99999999.99"
          step="0.01"
          required
          value={total}
          onChange={(e) => setTotal(e.target.value)}
          disabled={busy}
        />
      </label>
      {quote.items.length > 1 && (
        <label className="row">
          <input
            type="checkbox"
            checked={explain}
            onChange={(e) => setExplain(e.target.checked)}
            disabled={busy}
          />
          أضف تفصيل السعر للعميل
        </label>
      )}
      {explain && (
        <fieldset className="stack" disabled={busy}>
          <legend>سعر البيع لكل بند بالجنيه</legend>
          <small>
            العميل هيشوف المبالغ والشروط. ما تكتبش تكاليف المطبعة الداخلية.
          </small>
          {amounts.map((value, index) => {
            const item = quote.items[index];
            return (
              <label key={index}>
                {item
                  ? `${index + 1}. ${item.title} × ${item.quantity}`
                  : "تكلفة التسليم"}
                <input
                  type="number"
                  name="amount"
                  inputMode="decimal"
                  required
                  min="0"
                  max="99999999.99"
                  step="0.01"
                  value={value}
                  onChange={(e) =>
                    setAmounts(
                      amounts.map((amount, n) =>
                        n === index ? e.target.value : amount,
                      ),
                    )
                  }
                />
              </label>
            );
          })}
          <div role="status" aria-atomic="true">
            {sum === undefined ? (
              "اكتب المبالغ شاملة تكلفة التسليم."
            ) : (
              <strong>
                مجموع البنود والتسليم <bdi>{egp(sum / 100)}</bdi>
              </strong>
            )}
            {difference !== undefined &&
              (difference === 0 ? (
                <p>المجموع مطابق للإجمالي النهائي.</p>
              ) : (
                <p className="error">
                  المجموع {difference > 0 ? "أعلى" : "أقل"} من الإجمالي النهائي
                  بمبلغ <bdi>{egp(Math.abs(difference) / 100)}</bdi>.
                </p>
              ))}
          </div>
        </fieldset>
      )}
      <label>
        المواصفات المتفق عليها وتفاصيل الشحن وشروط العرض
        <textarea
          name="message"
          required
          minLength={3}
          maxLength={1000}
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
          disabled={busy}
        />
      </label>
      {!!terms && terms.trim().length < 3 && (
        <p role="alert">اكتب شروط العرض في ٣ حروف على الأقل.</p>
      )}
      {explain && (
        <div className="offer-preview">
          <strong>نص العرض اللي هيوصل للعميل</strong>
          <p className="whitespace">{message}</p>
          <small>
            <bdi dir="ltr">{message.length} / 1000</bdi>
          </small>
          {message.length > 1000 && <p role="alert">اختصر النص قبل النشر.</p>}
        </div>
      )}
      <button
        className="button"
        disabled={busy || invalid || terms.trim().length < 3}
      >
        نشر العرض للعميل
      </button>
    </form>
  );
}

export function QuoteDesk({
  quotes,
  refresh,
}: {
  quotes: ReturnType<typeof staffView>[];
  refresh: () => Promise<void>;
}) {
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const visible = quotes.filter(
    (q) =>
      (!filter || q.status === filter) &&
      [q.number, q.name, q.phone]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="stack">
      <div className="grid two">
        <label>
          بحث بالاسم أو الرقم
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          حالة العرض
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">الكل</option>
            {Object.entries(quoteLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {!visible.length && <p>مفيش عروض مطابقة حاليًا.</p>}
      {visible.map((q) => (
        <article key={q.number} className="panel stack brief">
          <div className="row between">
            <h2>{q.name}</h2>
            <a dir="ltr" href={`tel:${q.phone}`}>
              {q.phone}
            </a>
            <time>{new Date(q.createdAt).toLocaleDateString("ar-EG")}</time>
          </div>
          <QuoteSummary quote={q} />
          {q.items.map((i, n) =>
            i.files.map((id, k) => (
              <a
                key={id}
                className="text-link"
                href={`/api/v1/admin/files/${id}`}
              >
                تحميل مرفق {k + 1} — البند {n + 1} · {i.title}
              </a>
            )),
          )}
          {q.status === "pending" && (
            <OfferForm
              key={q.version}
              quote={q}
              busy={busy}
              publish={async (total, message) => {
                setBusy(true);
                setMessage("");
                try {
                  await api(
                    "admin/quotations",
                    { total, message, number: q.number, version: q.version },
                    "PATCH",
                  );
                  await refresh();
                  setMessage("العرض متاح للعميل في التتبّع. بلّغه بمراجعته.");
                } catch (err) {
                  setMessage((err as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
          {q.status === "accepted" && (
            <p className="notice">
              اتصل بالعميل لتأكيد خطوات التنفيذ والدفع. قبول العرض لا يبدأ
              الطباعة.
            </p>
          )}
          <a
            className="text-link"
            href={quoteMessage(q, `2${q.phone}`)}
            target="_blank"
            rel="noreferrer"
          >
            متابعة مع العميل على واتساب
          </a>
        </article>
      ))}
    </section>
  );
}
