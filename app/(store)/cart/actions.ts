"use server";

import { revalidatePath } from "next/cache";
import { readCart, writeCart } from "@/lib/cart";
import { formString, parsePositiveInt } from "@/lib/validation";

export async function updateCartQuantity(formData: FormData): Promise<void> {
  const id = formString(formData, "id", 64);
  const quantity = parsePositiveInt(formString(formData, "quantity", 12), 1_000_000);
  if (!id || !quantity) return;
  const cart = await readCart();
  const item = cart.items.find((entry) => entry.id === id);
  if (!item) return;
  item.quantity = quantity;
  await writeCart(cart);
  revalidatePath("/cart");
  revalidatePath("/checkout");
}

export async function removeCartItem(formData: FormData): Promise<void> {
  const id = formString(formData, "id", 64);
  if (!id) return;
  const cart = await readCart();
  cart.items = cart.items.filter((entry) => entry.id !== id);
  await writeCart(cart);
  revalidatePath("/cart");
  revalidatePath("/checkout");
}

export async function clearCartAction(): Promise<void> {
  const cart = await readCart();
  cart.items = [];
  await writeCart(cart);
  revalidatePath("/cart");
  revalidatePath("/checkout");
}
