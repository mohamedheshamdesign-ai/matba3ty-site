/** Design files a customer adds to a product before WhatsApp opens. */
export type DesignFile = { id: string; name: string };

/** The same limit as the quote request. */
export const DESIGN_FILES_LIMIT = 3;
export const DESIGN_FILE_TYPES = ".pdf,.ai,.psd,.png,.jpg,.jpeg";
/** The answer to «التصميم جاهز؟» that opens the upload. */
/** The order was already sent and its record could not take the new file. */
export const LATE_FILE = "الملف اترفع، بس ما اتسجّلش مع الطلب اللي بعته. دوس «أكد على واتساب» تاني، أو ابعته في المحادثة.";
export const DESIGN_READY = "عندي تصميم جاهز";

/** What the message and the record say about the design. A ready design that
 * was not uploaded is promised in the chat, so staff know to wait for it. */
export function designLine(answer: string | undefined, files: readonly DesignFile[] = []): string {
  const said = answer?.trim() ?? "";
  if (said !== DESIGN_READY) return said;
  if (!files.length) return `${DESIGN_READY}، وهبعت التصميم هنا`;
  return `${DESIGN_READY}، ورفعته على الموقع (${files.map((file) => file.name).join("، ")})`;
}

const isId = (value: unknown) => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
export const isDesignFiles = (value: unknown): value is DesignFile[] =>
  Array.isArray(value) && value.length <= DESIGN_FILES_LIMIT &&
  value.every((file: Partial<DesignFile> | null) => !!file && isId(file.id) && typeof file.name === "string");
