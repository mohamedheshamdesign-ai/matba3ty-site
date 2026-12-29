import { useMemo, useState } from "react";
import { suggestedCopyFixes, type CopyFix } from "@/lib/copy-fixes";
import type { ShopConfig } from "@/lib/schema";

const fieldNames: Record<CopyFix["field"], string> = {
  name: "الاسم", description: "الوصف", shortDescription: "الوصف القصير",
  seoDescription: "وصف جوجل", socialDescription: "وصف المشاركة",
  englishDescription: "الوصف الإنجليزي", seoDescriptionEn: "وصف جوجل الإنجليزي",
};

/** Corrections waiting for approval: a misspelled name, or a text asking the
 * customer to choose something the product does not offer. Old beside new, and
 * nothing is saved until the button is pressed. */
export function CopyFixes({ config, apply }: { config: ShopConfig; apply: (keys: string[]) => void }) {
  const fixes = useMemo(() => suggestedCopyFixes(config), [config]);
  const [open, setOpen] = useState(false);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  if (!fixes.length) return null;
  const chosen = fixes.filter((fix) => !skipped.has(fix.key)).map((fix) => fix.key);
  const toggle = (key: string) => setSkipped((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  return (
    <div className="pm-fixes">
      <div className="pm-launch">
        <p>فيه تصحيحات مقترحة في أسماء ونصوص المنتجات: <bdi>{fixes.length}</bdi></p>
        <button type="button" className="button secondary" aria-expanded={open} aria-controls="copy-fixes" onClick={() => setOpen(!open)}>
          {open ? "إخفاء" : "راجع التصحيحات"}
        </button>
      </div>
      {open && (
        <div id="copy-fixes" className="pm-stack">
          <p className="muted">شيل العلامة من أي سطر عايزه يفضل زي ما هو. الأسعار والصور والروابط مش بتتغيّر.</p>
          <div className="admin-table-wrap">
            <table className="admin-table fixes-table">
              <thead><tr><th>صحّح</th><th>المكان</th><th>مكتوب دلوقتي</th><th>هيبقى</th></tr></thead>
              <tbody>
                {fixes.map((fix) => {
                  const english = fix.field === "englishDescription" || fix.field === "seoDescriptionEn";
                  const words = { dir: english ? "ltr" : "rtl", lang: english ? "en" : "ar" };
                  return (
                    <tr key={fix.key}>
                      <td data-label="صحّح"><input type="checkbox" checked={!skipped.has(fix.key)} onChange={() => toggle(fix.key)}
                        aria-label={`صحّح ${fieldNames[fix.field]} في ${fix.owner}`} /></td>
                      <td data-label="المكان"><span>{fix.field === "name"
                        ? fix.kind === "category" ? "اسم تصنيف" : "اسم منتج"
                        : <>{fieldNames[fix.field]} <small>({fix.owner})</small></>}</span></td>
                      <td data-label="مكتوب دلوقتي"><span {...words}>{fix.from}</span></td>
                      <td data-label="هيبقى"><strong {...words}>{fix.to}</strong></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button type="button" className="button" disabled={!chosen.length} onClick={() => apply(chosen)}>
            {`احفظ التصحيحات (${chosen.length})`}
          </button>
        </div>
      )}
    </div>
  );
}
