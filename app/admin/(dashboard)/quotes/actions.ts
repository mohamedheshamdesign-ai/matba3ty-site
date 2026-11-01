"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, requireUser } from "@/lib/auth";
import { toCents } from "@/lib/money";
import {
  QUOTE_STATUSES,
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
  const quote = getQuoteByNumber(number);
  if (!quote || !QUOTE_STATUSES.includes(status as QuoteStatus)) {
    redirect(`/admin/quotes/${encodeURIComponent(number)}?error=invalid`);
  }

  let quotedAmountCents: number | null = null;
  if (amountRaw) {
    try {
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(amountRaw)) throw new Error("invalid");
      quotedAmountCents = toCents(amountRaw);
    } catch {
      redirect(`/admin/quotes/${encodeURIComponent(quote.number)}?error=amount`);
    }
  }

  updateQuote({
    id: quote.id,
    status: status as QuoteStatus,
    quotedAmountCents,
    adminResponse,
    actorId: user.id,
  });
  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "quote.update",
    entity: "quote",
    entityId: quote.id,
    details: { number: quote.number, status, quotedAmountCents },
  });
  revalidatePath("/admin/quotes");
  revalidatePath(`/admin/quotes/${quote.number}`);
  redirect(`/admin/quotes/${encodeURIComponent(quote.number)}?saved=1`);
}
