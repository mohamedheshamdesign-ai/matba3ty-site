import { useMemo, useState } from "react";
import { api } from "@/lib/client";
import { choiceSetupRows, type ChoiceWords, type SetupPick, type SetupRow } from "@/lib/choice-setup";
import type { PriceSheet } from "@/lib/price-sheet";
import type { ShopConfig } from "@/lib/schema";

const money = (value: string) => Number(value) > 0 ? `${Number(value).toLocaleString("en-US")} جنيه` : "من غير سعر";
const Lines = ({ list }: { list: ChoiceWords[] }) => list.length ? (
  <ul className="setup-lines">{list.map(({ name, values }) => (
    <li key={name}>{name}: {values.map((value, at) => <span key={value}>{at > 0 && "، "}<bdi dir="rtl">{value}</bdi></span>)}</li>
  ))}</ul>
) : <>من غير اختيارات</>;

/** The owner's handwritten choices and their price file, one line a product:
 * what the customer sees today and what they will see. Only ticked lines are
 * saved. */
export function ChoiceSetup({ config, apply }: {
  config: ShopConfig;
  apply: (picks: SetupPick[], file?: File) => unknown;
}) {
  const [file, setFile] = useState<File>();
  const [sheet, setSheet] = useState<PriceSheet>();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const rows = useMemo(() => choiceSetupRows(config, sheet), [config, sheet]);
  const ready = rows.filter((row) => !row.needsFile);
  const picks = ready.filter((row) => ticked.has(row.id)).map((row): SetupPick => ({
    id: row.id, answers: row.ask ? { [row.ask.groupId]: answers[row.id] ?? row.ask.suggested } : {},
  }));
  const all = ready.length > 0 && picks.length === ready.length;
  const tick = (id: string, on: boolean) => setTicked((now) => {
    const next = new Set(now);
    if (on) next.add(id); else next.delete(id);
    return next;
  });

  async function read(chosen?: File) {
    setFile(undefined);
    setSheet(undefined);
    setError("");
    if (!chosen) return;
    setReading(true);
    const form = new FormData();
    form.set("file", chosen);
    try {
      setSheet(await api<PriceSheet>("admin/choice-setup", form));
      setFile(chosen);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر فتح الملف. جرّب تاني.");
    } finally {
      setReading(false);
    }
  }

  const cell = (row: SetupRow) => row.needsFile
    ? <td colSpan={3} data-label="الاختيارات"><span className="muted">مستني ملف التسعير، عشان كل اختيار يبقى بسعره.</span></td>
    : <>
      <td data-label="دلوقتي">{row.choices ? <Lines list={row.choices.from} /> : "زي ما هي"}</td>
      <td data-label="هيبقى">
        {row.choices ? <Lines list={row.choices.to} /> : "زي ما هي"}
        {row.ask && (
          <label className="field">{row.ask.question}
            <select value={answers[row.id] ?? row.ask.suggested} onChange={(event) => setAnswers({ ...answers, [row.id]: event.target.value })}>
              {row.ask.options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
        )}
      </td>
      <td data-label="يبدأ من">{row.price
        ? <span>{money(row.price.from)} ← <strong>{money(row.price.to)}</strong>{row.price.cells > 1 && <><br /><small>{row.price.cells} سعر من الملف</small></>}</span>
        : "السعر زي ما هو"}</td>
    </>;

  return (
    <div className="pm-stack">
      <p>علّم على المنتجات اللي موافق عليها واحفظ. مفيش حاجة بتتغيّر قبل ما تحفظ، وتقدر تعدّل أي اختيار بعدها من صفحة المنتج.</p>
      <label className="field">ملف التسعير بتاعك (Excel)
        <input type="file" accept=".xlsx" disabled={reading} onChange={(event) => void read(event.target.files?.[0])} />
        <small>بناخد منه أسعار البيع بس، والملف نفسه مش بيتحفظ. لما تغيّر أسعارك في Excel ارفعه هنا تاني.</small>
      </label>
      {reading && <p role="status">بنقرا الملف…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {!!sheet?.doubts.length && (
        <details className="notice">
          <summary>{sheet.doubts.length} سعر في الملف محتاجين تبص عليهم</summary>
          <p>الأرقام دي بتقول إن ورق أخف أو كمية أقل أغلى من اللي بعدها. لو غلط، صلّحها في Excel وارفعه تاني.</p>
          <ul>{sheet.doubts.map((doubt) => (
            <li key={doubt.product + doubt.text}>{config.products.find((item) => item.id === doubt.product)?.name}: {doubt.text}</li>
          ))}</ul>
        </details>
      )}
      {rows.length ? <>
        <div className="admin-table-wrap">
          <table className="admin-table fixes-table setup-table">
            <thead><tr>
              <th><input type="checkbox" aria-label="موافق على الكل" checked={all} disabled={!ready.length}
                onChange={() => setTicked(all ? new Set() : new Set(ready.map((row) => row.id)))} /></th>
              <th>المنتج</th><th>دلوقتي</th><th>هيبقى</th><th>يبدأ من</th>
            </tr></thead>
            <tbody>{rows.map((row) => (
              <tr key={row.id}>
                <td data-label="موافق"><input type="checkbox" aria-label={`موافق على ${row.name}`} disabled={row.needsFile} checked={!row.needsFile && ticked.has(row.id)}
                  onChange={(event) => tick(row.id, event.target.checked)} /></td>
                <td data-label="المنتج"><strong>{row.name}</strong></td>
                {cell(row)}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <button type="button" className="button" disabled={!picks.length || reading} onClick={() => apply(picks, file)}>
          {`احفظ اللي وافقت عليه (${picks.length})`}
        </button>
      </> : <p role="status">{sheet ? "أسعار الملف هي نفس الأسعار اللي على الموقع." : "كل الاختيارات متظبطة. ارفع ملف التسعير لما أسعارك تتغيّر."}</p>}
    </div>
  );
}
