"use client";

// What stands beside this product's sizes in the drawing the customer sees,
// with that drawing under it, so the owner picks by looking.
import { useState } from "react";
import { BESIDES, besideOf, type BesideChoice, type BesideKind, customBeside, readPrintSize } from "@/lib/size-guide";
import { SizeGuide } from "./v2/size-guide";

export function SizeBeside({ value, sizes, read, onChange }: {
  value?: BesideChoice;
  /** The size texts as the customer reads them, the first shown one first. */
  sizes: string[];
  read: (label?: string) => ReturnType<typeof readPrintSize>;
  onChange: (value?: BesideChoice) => void;
}) {
  const drawn = sizes.filter((text) => read(text));
  const [picked, setPicked] = useState("");
  const shown = drawn.includes(picked) ? picked : drawn[0];
  const size = read(shown);
  if (!size) return null;
  const tooFar = !!value && (value.kind !== "custom" || !!customBeside(value)) && besideOf(size, value).kind !== value.kind;
  return (
    <div className="size-beside">
      <div className="size-beside-fields">
        <label className="field">جنب المقاس يظهر إيه؟
          <select name="sizeBeside" value={value?.kind ?? ""} onChange={(event) => {
            const kind = event.target.value as BesideKind | "";
            onChange(!kind ? undefined : kind === "custom" ? { kind, name: value?.name, size: value?.size } : { kind });
          }}>
            <option value="">تلقائي (كارت للصغير وشخص للكبير)</option>
            {Object.entries(BESIDES).map(([kind, thing]) => <option key={kind} value={kind}>{thing.label}</option>)}
            <option value="custom">حاجة تانية أكتبها أنا</option>
          </select>
        </label>
        {value?.kind === "custom" && <div className="pm-pair">
          <label className="field">اسمها
            <input name="besideName" maxLength={40} placeholder="مثلًا: كتاب مدرسة" value={value.name ?? ""} onChange={(event) => onChange({ ...value, name: event.target.value })} />
          </label>
          <label className="field">مقاسها
            <input name="besideSize" maxLength={40} placeholder="مثلًا: 20 × 28 سم" value={value.size ?? ""} onChange={(event) => onChange({ ...value, size: event.target.value })} />
          </label>
        </div>}
        {value?.kind === "custom" && !customBeside(value) && <small role="status">اكتب الاسم والمقاس عشان تظهر. لحد ما تكتبهم هيظهر التلقائي.</small>}
        {tooFar && <small role="status">الفرق كبير أوي بين الاتنين في المقاس ده، فهيظهر {besideOf(size).label} مكانها.</small>}
        {drawn.length > 1 && <label className="field">شوفها على مقاس
          <select value={shown} onChange={(event) => setPicked(event.target.value)}>
            {drawn.map((text) => <option key={text} value={text}>{text}</option>)}
          </select>
        </label>}
      </div>
      <SizeGuide size={size} compare={value} />
    </div>
  );
}
