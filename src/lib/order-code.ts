// A short code written in the WhatsApp message and saved with the click, so
// staff can match the chat they see to the record in the dashboard.

/** No letter or digit that can be misread or misheard: 0 O 1 I L. */
export const codeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const orderCodePattern = /^W-[2-9A-HJKMNP-Z]{5}$/;

export function newOrderCode(): string {
  // Bytes past the last full round are drawn again, so every sign is equally likely.
  const limit = 256 - (256 % codeAlphabet.length);
  let code = "";
  while (code.length < 5)
    for (const byte of crypto.getRandomValues(new Uint8Array(8)))
      if (byte < limit && code.length < 5) code += codeAlphabet[byte % codeAlphabet.length];
  return `W-${code}`;
}

export function withOrderCode(text: string, code: string, english = false): string {
  return `${text}\n\n${english ? "Order code" : "كود الطلب"}: ${code}`;
}

/** As staff type it from a chat: small letters, no dash, or just the code. */
export function readOrderCode(text: string): string {
  const plain = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return plain.length === 6 && plain.startsWith("W") ? `W-${plain.slice(1)}` : plain.length === 5 ? `W-${plain}` : "";
}

let last: { key: string; code: string } | undefined;
const storage = "mt_order_code";
/** The same request pressed again keeps its code, also after the phone comes
 * back from WhatsApp and reloads the page. */
export function orderCodeFor(key: string): string {
  if (last?.key === key) return last.code;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storage) || "null");
    if (saved?.key === key && orderCodePattern.test(saved.code)) return (last = saved as typeof last)!.code;
  } catch { /* storage off: this page still remembers */ }
  last = { key, code: newOrderCode() };
  try { sessionStorage.setItem(storage, JSON.stringify(last)); } catch { /* same */ }
  return last.code;
}
