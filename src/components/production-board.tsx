"use client";

// Every open job in the column it is standing in. Moving a job follows the
// same rules as its own page, so the board can never skip the customer's
// approval or the quality check.
import { useState } from "react";
import { api, egp } from "@/lib/client";
import { shopDay } from "@/lib/books";
import type { OrderStatus } from "@/lib/schema";
import { moveName, nextStatuses, statusLabels, statusName } from "@/lib/order-status";
import type { Action, Data } from "./admin";
import { ask } from "./confirm-dialog";
import { nextStep, type QueueTarget } from "./work-queue";

type Order = Data["orders"][number];
/** The moves staff may make now. The server checks every one of them again. */
export function allowedMoves(order: Order): OrderStatus[] {
  return nextStatuses(order).filter((status) => {
    // Only the customer approves the design, from the tracking page.
    if (status === "approved") return false;
    if (status === "ready" && !order.job?.checked) return false;
    if (order.paymentReversed && ["production", "ready", "shipped"].includes(status)) return false;
    return status !== "production" ||
      (!!order.proof?.approvedAt && (["cod", "whatsapp"].includes(order.payment) || order.paymentVerified));
  });
}
const columns: { title: string; tone: string; statuses: OrderStatus[] }[] = [
  { title: "التصميم", tone: "violet", statuses: ["new", "design_review"] },
  { title: "جاهز للطباعة", tone: "blue", statuses: ["approved"] },
  { title: statusLabels.production, tone: "indigo", statuses: ["production"] },
  { title: `${statusLabels.ready} أو الاستلام`, tone: "orange", statuses: ["ready"] },
  { title: statusLabels.shipped, tone: "green", statuses: ["shipped"] },
];

export function ProductionBoard({ data, action, busy, open }: {
  data: Data; action: Action; busy: boolean; open: (section: "orders", target: QueueTarget) => void;
}) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState<string[]>([]);
  const today = shopDay();
  const jobs = data.orders.filter((order) =>
    [order.number, order.customer?.name, order.customer?.phone, order.job?.assignee, ...order.lines.map((line) => line.productName)]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const late = (order: Order) => !!order.job?.due && order.job.due < today && !["ready", "shipped"].includes(order.status);
  return (
    <div className="stack">
      <label className="list-search"><span className="sr-only">بحث في اللوحة</span>
        <input type="search" value={query} placeholder="ابحث برقم الطلب أو العميل أو المنتج…" onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="board">
        {columns.map(({ title, tone, statuses }) => {
          const all = jobs.filter((order) => statuses.includes(order.status)).sort((a, b) =>
            Number(late(b)) - Number(late(a)) || Number(b.job?.priority === "urgent") - Number(a.job?.priority === "urgent") ||
            (a.job?.due || "9999").localeCompare(b.job?.due || "9999") || a.createdAt.localeCompare(b.createdAt));
          const cards = showAll.includes(title) ? all : all.slice(0, 6);
          return (
            <section key={title} className="board-column" data-stage={tone} aria-label={`${title}: ${all.length}`}>
              <h2>{title} <span>{all.length}</span></h2>
              {cards.map((order) => {
                // Printing ends with one check of the count and the quality.
                const uncheckedJob = order.status === "production" && !order.job?.checked && !order.reviewOnly && !order.paymentReversed && data.permissions.includes("orders");
                const move = allowedMoves(order).find((status) => status !== "cancelled");
                return (
                  <article key={order.id} className="board-card" data-late={late(order) || undefined}>
                    <button type="button" className="board-open" data-work-id={order.id} onClick={() => open("orders", { id: order.id })}>
                      <strong>{order.lines[0]?.productName}{order.lines.length > 1 && ` +${order.lines.length - 1}`}</strong>
                      <span>{order.customer?.name ?? "—"}</span>
                      <small><bdi dir="ltr">{order.number}</bdi></small>
                      {(late(order) || order.job?.priority === "urgent" || order.job?.due) && <span className="board-marks">
                        {late(order) ? <em data-tone="red">متأخر</em> : order.job?.due === today ? <em data-tone="orange">النهاردة</em> : order.job?.due ? <small>تجهيز <bdi>{order.job.due.slice(5).split("-").reverse().map(Number).join("/")}</bdi></small> : null}
                        {order.job?.priority === "urgent" && <em data-tone="red">عاجل</em>}
                      </span>}
                      {["ready", "shipped"].includes(order.status) && Number(order.money.rest) > 0 && <small>باقي عليه <bdi>{egp(order.money.rest)}</bdi></small>}
                      {!move && !uncheckedJob && <small>{nextStep(order, data.permissions)}</small>}
                    </button>
                    {uncheckedJob && !move && <button type="button" className="chip-button" disabled={busy} aria-label={`راجعت الجودة والكمية: ${order.number}`}
                      onClick={async () => {
                        const many = order.lines.length > 1;
                        if (many && !(await ask({
                          title: `راجعت كل بنود الطلب ${order.number}؟`,
                          effect: `${order.lines.map((line) => line.productName).join("، ")}. كلهم هيتسجلوا «اكتمل البند».`,
                          yes: "كلهم تمام", no: "لسه",
                        }))) return;
                        void action(() => api("admin/jobs", { kind: "job", number: order.number, value: {
                          ...(order.job ?? { assignee: "", priority: "normal", due: "", notes: "", version: 0 }),
                          ...(many && { items: order.lines.map(() => "finished") }), checked: true,
                        } }, "PATCH"), `الطلب ${order.number}: اتراجعت جودته وكميته.`);
                      }}>راجعت الجودة والكمية</button>}
                    {move && <button type="button" className="chip-button" disabled={busy} aria-label={`${moveName(move, order)}: ${order.number}`}
                      onClick={() => void action(() => api("admin/orders", { id: order.id, status: move }, "PATCH"), `الطلب ${order.number}: ${statusName({ ...order, status: move })}.`)}>{moveName(move, order)}</button>}
                  </article>
                );
              })}
              {!all.length && <p className="muted">فاضي</p>}
              {all.length > cards.length && <button type="button" className="text-link" onClick={() => setShowAll([...showAll, title])}>كمان {all.length - cards.length}</button>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
