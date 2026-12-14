"use client";
import { useState } from "react";
import type { staffView } from "@/lib/quotations";
import { api } from "@/lib/client";
import { QuoteSummary, quoteLabels, quoteMessage } from "./quote-summary";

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
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.currentTarget));
                setBusy(true);
                setMessage("");
                try {
                  await api(
                    "admin/quotations",
                    { ...data, number: q.number, version: q.version },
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
                />
              </label>
              <label>
                المواصفات المتفق عليها وتفاصيل الشحن وشروط العرض
                <textarea
                  name="message"
                  required
                  minLength={3}
                  maxLength={1000}
                />
              </label>
              <button className="button" disabled={busy}>
                نشر العرض للعميل
              </button>
            </form>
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
