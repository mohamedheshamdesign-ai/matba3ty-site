import type { customerView } from "@/lib/quotations";
import { egp } from "@/lib/client";
import { dayPassed } from "@/lib/books";
import { whatsappUrl } from "@/lib/whatsapp-order";

export type Quote = ReturnType<typeof customerView> & { orderNumber?: string };
export const quoteLabels = {
  pending: "بانتظار التسعير",
  offered: "عرض جاهز للمراجعة",
  accepted: "تم قبول العرض",
  declined: "تم رفض العرض",
};

/** The form may start the notes with the same choices; say them once. */
function ownNotes(item: Quote["items"][number]) {
  const { notes, choicesSummary } = item;
  return choicesSummary && notes.startsWith(choicesSummary)
    ? notes.slice(choicesSummary.length).replace(/^[\s·—-]+/, "")
    : notes;
}

/** One wording for an offer's total, wherever it is read. */
export const offerTotalName = "إجمالي العرض شامل التسليم";
const longDay = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
export const sayDay = (day: string) => longDay.format(new Date(`${day}T12:00:00Z`));
export function offerNotes(offer: NonNullable<Quote["offer"]>): string[] {
  return [
    offer.leadTime ? `هيجهز في: ${offer.leadTime}` : "",
    offer.deposit ? `العربون المطلوب: ${egp(offer.deposit)}` : "",
    offer.validUntil ? `${dayPassed(offer.validUntil) ? "العرض انتهى" : "العرض ساري لحد"} ${sayDay(offer.validUntil)}` : "",
  ].filter(Boolean);
}

export function QuoteSummary({ quote }: { quote: Quote }) {
  return (
    <>
      <div className="row between">
        <strong dir="ltr">{quote.number}</strong>
        <span className={`badge badge-${quote.status}`}>{quoteLabels[quote.status]}</span>
      </div>
      {quote.items.map((item, index) => {
        const notes = ownNotes(item);
        return (
        <div className="brief-line" key={index}>
          <strong>
            {item.title} × {item.quantity}
          </strong>
          {item.width && item.height && (
            <span>
              {" "}
              ·{" "}
              <bdi dir="ltr">
                {item.width / 10} × {item.height / 10}
              </bdi>{" "}
              سم
            </span>
          )}
          {!!item.fileCount && <span> · عدد الملفات {item.fileCount}</span>}
          {item.choicesSummary && <p className="brief-choices">{item.choicesSummary}</p>}
          {notes && <p className="whitespace">{notes}</p>}
        </div>
        );
      })}
      {quote.destination && <p>التسليم المطلوب — {quote.destination}</p>}
      {quote.offer && (
        <div className="offer">
          <strong>{offerTotalName}: {egp(quote.offer.total)}</strong>
          {offerNotes(quote.offer).map((note) => <p key={note}>{note}</p>)}
          <p className="whitespace">{quote.offer.message}</p>
        </div>
      )}
    </>
  );
}

export function quoteMessage(quote: Quote, phone: string) {
  const text = [
    `عرض سعر ${quote.number}`,
    ...quote.items.map(
      (i) =>
        `${i.title} × ${i.quantity}${i.width ? ` — ${i.width / 10} × ${(i.height ?? 0) / 10} سم` : ""}${i.choicesSummary ? ` — ${i.choicesSummary}` : ""}`,
    ),
    quote.offer
      ? [`${offerTotalName}: ${egp(quote.offer.total)}`, ...offerNotes(quote.offer)].join("\n")
      : "برجاء مراجعة المواصفات والتسليم",
  ].join("\n");
  return whatsappUrl(phone, text);
}
