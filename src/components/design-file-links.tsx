import { Download } from "lucide-react";
import type { LeadFile } from "@/lib/whatsapp-leads";

/** The designs a customer uploaded with a WhatsApp order, one press each. */
export function DesignFileLinks({ files, names, missing }: {
  files: readonly LeadFile[] | undefined;
  /** The customer's message names a file that did not arrive. */
  missing?: boolean;
  /** What was asked for, to say which product a file belongs to. */
  names?: readonly string[];
}) {
  const warning = missing && <p className="design-file-missing">العميل كتب إنه رفع تصميم، والملف ما وصلش هنا. اطلبه منه على واتساب.</p>;
  if (!files?.length) return warning || null;
  return (<>
    {warning}
    <ul className="design-file-links" aria-label="ملفات التصميم من العميل">
      {files.map((file) => {
        const product = names && names.length > 1 && file.line !== undefined ? names[file.line] : undefined;
        return (
          <li key={`${file.id}-${file.line ?? ""}`}>
            <a className="text-link" href={`/api/v1/admin/files/${file.id}`}>
              <Download size={16} aria-hidden="true" /> <span className="sr-only">نزّل </span><bdi>{file.name}</bdi>
            </a>
            {product && <small>{product}</small>}
          </li>
        );
      })}
    </ul>
  </>);
}
