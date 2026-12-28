/** Numbers as people type them here: Arabic digits, an Arabic decimal mark
 * and thousands separators all become a plain "1234.5". */
export function plainNumber(text: string): string {
  return text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/٫/g, ".")
    .replace(/[,،٬](?=\d{3}(\D|$))/g, "")
    .replace(/[,،٬]/g, ".")
    .trim();
}
