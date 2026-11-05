"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireUser } from "@/lib/auth";
import {
  ORDER_STATUSES,
  getOrderByNumber,
  updateOrderPayment,
  updateOrderStatus,
  type OrderStatus,
} from "@/lib/orders";
import { formString } from "@/lib/validation";

export async function updateOrderStatusAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const number = formString(formData, "number", 40);
  const status = formString(formData, "status", 30);
  const note = formString(formData, "note", 500);
  const internalNote = formString(formData, "internalNote", 500);
  const order = getOrderByNumber(number);
  if (!order || !ORDER_STATUSES.includes(status as OrderStatus)) {
    redirect(`/admin/orders/${encodeURIComponent(number)}?error=invalid`);
  }
  let result: { changed: boolean };
  try {
    result = updateOrderStatus(
      order.id,
      status as OrderStatus,
      user.id,
      note || undefined,
      internalNote || undefined,
    );
  } catch (error) {
    const code =
      error instanceof Error && error.message === "INVALID_TRANSITION"
        ? "transition"
        : "invalid";
    redirect(`/admin/orders/${encodeURIComponent(order.number)}?error=${code}`);
  }
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "order.status",
    entity: "order",
    entityId: order.id,
    details: { number: order.number, status, note, hasInternalNote: Boolean(internalNote) },
  });
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${order.number}`);
  redirect(
    `/admin/orders/${encodeURIComponent(order.number)}?saved=${result.changed ? "status" : "same"}`,
  );
}

export async function updateOrderPaymentAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const number = formString(formData, "number", 40);
  const paymentStatus = formString(formData, "paymentStatus", 30);
  const order = getOrderByNumber(number);
  if (!order) redirect("/admin/orders");
  let result: { changed: boolean };
  try {
    result = updateOrderPayment(order.id, paymentStatus);
  } catch {
    redirect(`/admin/orders/${encodeURIComponent(order.number)}?error=payment`);
  }
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "order.payment",
    entity: "order",
    entityId: order.id,
    details: { number: order.number, paymentStatus },
  });
  revalidatePath(`/admin/orders/${order.number}`);
  redirect(
    `/admin/orders/${encodeURIComponent(order.number)}?saved=${result.changed ? "payment" : "payment-same"}`,
  );
}
