import type { customerView } from "@/lib/quotations";
import { egp } from "@/lib/client";
import { isPrelaunch } from "@/lib/prelaunch";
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
          <strong>{isPrelaunch() || quote.prelaunch ? "الإجمالي التقديري شامل تقدير التسليم" : "الإجمالي شامل التسليم"}: {egp(quote.offer.total)}</strong>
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
      ? `الإجمالي المؤكد شامل التسليم: ${egp(quote.offer.total)}`
      : "برجاء مراجعة المواصفات والتسليم",
  ].join("\n");
  return whatsappUrl(phone, text);
}
