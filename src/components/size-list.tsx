import { useImperativeHandle, useMemo, useState, type Ref } from "react";
import type { EditorGuard } from "./admin";
import { missingSizes, type SizeAnswer } from "@/lib/product-size";
import { LAUNCH_PRODUCT_IDS } from "@/lib/launch-products";
import type { ShopConfig } from "@/lib/schema";

/** Priced products with no size, the most asked for first, to fill in one
 * sitting: a box each, and one save for whatever was written. */
export function SizeList({ config, version, editorGuard, asked, apply }: {
  config: ShopConfig;
  version: string;
  /** Asks before the page is left with sizes nobody saved. */
  editorGuard: Ref<EditorGuard>;
  asked?: Record<string, number>;
  apply: (answers: SizeAnswer[]) => unknown;
}) {
  const rows = useMemo(() => missingSizes(config, asked, [...LAUNCH_PRODUCT_IDS]), [config, asked]);
  const [open, setOpen] = useState(false);
  const [written, setWritten] = useState<Record<string, { size: string; none: boolean }>>({});
  const answers = rows.flatMap((row): SizeAnswer[] => {
    const answer = written[row.id];
    return answer && (answer.none || answer.size.trim()) ? [{ id: row.id, ...answer }] : [];
  });
  useImperativeHandle(editorGuard, (): EditorGuard => ({ section: "products", version, changed: () => answers.length > 0 }));
  if (!rows.length) return null;
  const write = (id: string, answer: { size: string; none: boolean }) => setWritten((now) => ({ ...now, [id]: answer }));

  return (
    <div className="pm-fixes">
      <div className="pm-launch">
        <p>منتجات ليها سعر ومش مكتوب مقاسها: <bdi>{rows.length}</bdi></p>
        <button type="button" className="button secondary" aria-expanded={open} aria-controls="size-list" onClick={() => setOpen(!open)}>
          {open ? "إخفاء" : "اكتب المقاسات"}
        </button>
      </div>
      {open && (
        <form id="size-list" className="pm-stack" onSubmit={(event) => { event.preventDefault(); if (answers.length) apply(answers); }}>
          <p className="muted">اكتب المقاس اللي السعر محسوب عليه، والأكتر طلبًا فوق. اللي تسيبه فاضي العميل بيشوف جنبه «المقاس بنأكده معاك قبل الطباعة».</p>
          <ul className="size-list">
            {rows.map((row) => {
              const answer = written[row.id] ?? { size: "", none: false };
              return (
                <li key={row.id}>
                  <label className="field">{row.name}
                    <input value={answer.size} maxLength={80} placeholder="مثلًا: 9 × 5 سم" disabled={answer.none} enterKeyHint="next"
                      onChange={(event) => write(row.id, { size: event.target.value, none: false })} />
                  </label>
                  <div className="pm-row">
                    <label className="size-none"><input type="checkbox" checked={answer.none} aria-label={`${row.name} مالوش مقاس`}
                      onChange={(event) => write(row.id, { size: "", none: event.target.checked })} />مالوش مقاس</label>
                    {row.sheet && !answer.none && answer.size !== row.sheet && (
                      <button type="button" className="text-link" aria-label={`اكتب ${row.sheet} في ${row.name}`}
                        onClick={() => write(row.id, { size: row.sheet, none: false })}>في الحسبة: <bdi dir="rtl">{row.sheet}</bdi></button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <button type="submit" className="button" disabled={!answers.length}>{`احفظ المقاسات (${answers.length})`}</button>
        </form>
      )}
    </div>
  );
}
