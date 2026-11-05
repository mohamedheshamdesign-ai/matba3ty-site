"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireUser } from "@/lib/auth";
import { toCents } from "@/lib/money";
import {
  QUOTE_STATUSES,
  convertQuoteToOrder,
  getQuoteByNumber,
  updateQuote,
  type QuoteStatus,
} from "@/lib/quotes";
import { formString } from "@/lib/validation";

export async function updateQuoteAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const number = formString(formData, "number", 40);
  const status = formString(formData, "status", 30);
  const amountRaw = formString(formData, "quotedAmount", 30);
  const adminResponse = formString(formData, "adminResponse", 4000);
  const note = formString(formData, "note", 2000);
  const internalNote = formString(formData, "internalNote", 2000);
  const quote = getQuoteByNumber(number);
  if (!quote || !QUOTE_STATUSES.includes(status as QuoteStatus)) {
    redirect(`/admin/quotes/${encodeURIComponent(number)}?error=invalid`);
  }

  let quotedAmountCents: number | null | undefined = undefined;
  if (amountRaw) {
    try {
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(amountRaw)) throw new Error("invalid");
      quotedAmountCents = toCents(amountRaw);
    } catch {
      redirect(`/admin/quotes/${encodeURIComponent(quote.number)}?error=amount`);
    }
  }

  let result: { changed: boolean };
  try {
    result = updateQuote({
      id: quote.id,
      status: status as QuoteStatus,
      quotedAmountCents,
      adminResponse,
      actorId: user.id,
      note: note || undefined,
      internalNote: internalNote || undefined,
    });
  } catch (error) {
    const code =
      error instanceof Error && error.message === "INVALID_TRANSITION"
        ? "transition"
        : error instanceof Error && error.message === "QUOTE_AMOUNT_REQUIRED"
          ? "amount"
          : "invalid";
    redirect(`/admin/quotes/${encodeURIComponent(quote.number)}?error=${code}`);
  }
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "quote.update",
    entity: "quote",
    entityId: quote.id,
    details: {
      number: quote.number,
      status,
      quotedAmountCents,
      hasInternalNote: Boolean(internalNote),
    },
  });
  revalidatePath("/admin/quotes");
  revalidatePath(`/admin/quotes/${quote.number}`);
  redirect(
    `/admin/quotes/${encodeURIComponent(quote.number)}?saved=${result.changed ? "1" : "same"}`,
  );
}

export async function convertQuoteAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const number = formString(formData, "number", 40);
  const quote = getQuoteByNumber(number);
  if (!quote) redirect("/admin/quotes");
  let result: { orderId: string; number: string };
  try {
    result = convertQuoteToOrder(quote.id, user.id);
  } catch (error) {
    const code =
      error instanceof Error && error.message === "QUOTE_NOT_ACCEPTED"
        ? "not-accepted"
        : error instanceof Error && error.message === "QUOTE_AMOUNT_REQUIRED"
          ? "amount"
          : "invalid";
    redirect(`/admin/quotes/${encodeURIComponent(quote.number)}?error=${code}`);
  }
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "quote.convert",
    entity: "quote",
    entityId: quote.id,
    details: { number: quote.number, orderNumber: result.number },
  });
  revalidatePath("/admin/quotes");
  revalidatePath(`/admin/quotes/${quote.number}`);
  redirect(`/admin/orders/${encodeURIComponent(result.number)}`);
}
