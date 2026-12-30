import { useMemo, useState } from "react";
import { suggestedPaperFixes, type PaperFix } from "@/lib/paper-fixes";
import type { ShopConfig } from "@/lib/schema";

const money = (value: string) => `${Number(value).toLocaleString("en-US")} جنيه`;

/** Papers waiting for the owner, one line a product: what is suggested today
 * and what it becomes. A line counts only when it is ticked, because ticking
 * also says which paper the written price is for. */
export function PaperFixes({ config, apply }: {
  config: ShopConfig;
  apply: (picks: { key: string; paper: string }[]) => unknown;
}) {
  const fixes = useMemo(() => suggestedPaperFixes(config), [config]);
  const [open, setOpen] = useState(false);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [papers, setPapers] = useState<Record<string, string>>({});
  if (!fixes.length) return null;
  const paperOf = (fix: PaperFix) =>
    fix.options.some((option) => option.id === papers[fix.key]) ? papers[fix.key] : fix.suggested;
  const picks = fixes.filter((fix) => ticked.has(fix.key)).map((fix) => ({ key: fix.key, paper: paperOf(fix) }));
  const tick = (keys: string[], on: boolean) => setTicked((current) => {
    const next = new Set(current);
    for (const key of keys) if (on) next.add(key); else next.delete(key);
    return next;
  });

  const table = (kind: PaperFix["kind"], title: string, help: string, headings: [string, string]) => {
    const rows = fixes.filter((fix) => fix.kind === kind);
    if (!rows.length) return null;
    const all = rows.every((fix) => ticked.has(fix.key));
    return (
      <section className="pm-stack">
        <div className="pm-row pm-between">
          <h3>{title} <bdi>({rows.length})</bdi></h3>
          <button type="button" className="button secondary" onClick={() => tick(rows.map((fix) => fix.key), !all)}>
            {all ? "شيل العلامات" : "علّم الكل"}
          </button>
        </div>
        <p className="muted">{help}</p>
        <div className="admin-table-wrap">
          <table className="admin-table fixes-table">
            <thead><tr><th>موافق</th><th>المنتج</th><th>{headings[0]}</th><th>مكتوب دلوقتي</th><th>{headings[1]}</th></tr></thead>
            <tbody>
              {rows.map((fix) => (
                <tr key={fix.key}>
                  <td data-label="موافق"><input type="checkbox" checked={ticked.has(fix.key)} aria-label={`موافق على ${kind === "size" ? "مقاس" : "ورق"} ${fix.name}`}
                    onChange={(event) => tick([fix.key], event.target.checked)} /></td>
                  <td data-label="المنتج"><span>{fix.name}</span></td>
                  <td data-label={headings[0]}><span>{kind !== "coated"
                    ? fix.price ? money(fix.price) : "من غير سعر"
                    : Number(fix.addition) > 0 ? `+ ${money(fix.addition!)}` : "من غير زيادة"}</span></td>
                  <td data-label="مكتوب دلوقتي"><span>{fix.from}</span></td>
                  <td data-label={headings[1]}>
                    <select aria-label={`${kind === "size" ? "المقاس" : "الورق"} الجديد في ${fix.name}`} value={paperOf(fix)}
                      onChange={(event) => { setPapers({ ...papers, [fix.key]: event.target.value }); tick([fix.key], true); }}>
                      {fix.options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  };

  return (
    <div className="pm-fixes">
      <div className="pm-launch">
        <p>حاجات في الورق والمقاسات محتاجة موافقتك: <bdi>{fixes.length}</bdi></p>
        <button type="button" className="button secondary" aria-expanded={open} aria-controls="paper-fixes" onClick={() => setOpen(!open)}>
          {open ? "إخفاء" : "راجع الورق"}
        </button>
      </div>
      {open && (
        <div id="paper-fixes" className="pm-stack">
          {table("stiff", "كروت وفولدرات على ورق مكتبي",
            "اختار الورق اللي السعر المكتوب محسوب عليه وعلّم «موافق». السعر مش هيتغيّر، وأي وزن تاني هيبان للعميل «السعر يُأكد على واتساب» لحد ما تكتب زيادته.",
            ["سعر 100 بيبدأ من", "السعر ده على ورق إيه؟"])}
          {table("coated", "«كوشيه» من غير وزن",
            "اكتب وزنه لو عارفه، أو شيل الاختيار. الزيادة المكتوبة عليه بتفضل زي ما هي.",
            ["بيزوّد السعر", "هيبقى"])}
          {table("size", "الصفحة بتفتح على مقاس غير بتاع السعر",
            "السعر المكتوب بتاع المقاس الجديد، فخلّي الصفحة تفتح عليه. السعر نفسه مش هيتغيّر.",
            ["بيبدأ من", "هتفتح على"])}
          <button type="button" className="button" disabled={!picks.length} onClick={() => apply(picks)}>
            {`احفظ اللي وافقت عليه (${picks.length})`}
          </button>
        </div>
      )}
    </div>
  );
}
