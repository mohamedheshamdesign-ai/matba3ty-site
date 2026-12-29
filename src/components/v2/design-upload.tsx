"use client";
import { useEffect, useRef, useState } from "react";
import { FileCheck2, Upload, X } from "lucide-react";
import { uploadFile } from "@/lib/client";
import { DESIGN_FILES_LIMIT, DESIGN_FILE_TYPES, type DesignFile } from "@/lib/design-files";
import { ArtworkCheck } from "../artwork-check";

/** Millimetres of the size on screen, when the shop states one. */
export type ArtworkSize = { width: number; height: number };

/** Upload beside «عندي تصميم جاهز». Never required: WhatsApp stays open and
 * the message then says the design is coming there. The files wait in private
 * storage and reach staff with the order. */
export function DesignUpload({ files, onChange, size, sides, product }: {
  files: readonly DesignFile[];
  onChange: (files: DesignFile[]) => void;
  size?: ArtworkSize;
  sides?: number;
  /** Names the control when a page has more than one. */
  product?: string;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  /** The file just picked, looked at on this device only. */
  const [picked, setPicked] = useState<{ id: string; file: File } | null>(null);
  // A choice made while a file is on its way must not lose it.
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(files);
  const change = useRef(onChange);
  useEffect(() => { latest.current = files; change.current = onChange; });

  async function add(chosen: File[]) {
    setError("");
    if (chosen.length + files.length > DESIGN_FILES_LIMIT) return setError(`ارفع لحد ${DESIGN_FILES_LIMIT} ملفات للمنتج.`);
    try {
      for (const file of chosen) {
        setBusy("جاري الرفع…");
        const saved = await uploadFile(file, "design", (percent) => setBusy(`جاري الرفع… ${percent}٪`));
        if (/\.pdf$/i.test(file.name)) setPicked({ id: saved.id, file });
        if (latest.current.some((item) => item.id === saved.id)) continue;
        latest.current = [...latest.current, { id: saved.id, name: saved.name }];
        change.current([...latest.current]);
      }
    } catch (cause) {
      setError(`${(cause as Error).message} تقدر تكمّل وتبعته على واتساب.`);
    } finally {
      setBusy("");
    }
  }

  /** The button pressed goes away with its file: the keyboard stays here. */
  function remove(id: string) {
    onChange(files.filter((item) => item.id !== id));
    window.setTimeout(() => box.current?.querySelector("input")?.focus());
  }

  return (
    <div className="design-upload" ref={box}>
      {files.length > 0 && (
        <ul>
          {files.map((file) => (
            <li key={file.id}>
              <FileCheck2 size={20} aria-hidden="true" /> <bdi>{file.name}</bdi>
              <button type="button" aria-label={`شيل ${file.name}`} disabled={!!busy}
                onClick={() => remove(file.id)}><X size={18} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
      {files.length < DESIGN_FILES_LIMIT && (
        <label className="design-pick" data-busy={!!busy || undefined}>
          <input type="file" className="picker-input" multiple accept={DESIGN_FILE_TYPES} disabled={!!busy}
            aria-label={product ? `${files.length ? "ضيف ملف تاني" : "ارفع التصميم"}: ${product}` : undefined}
            onChange={(event) => {
              void add(Array.from(event.target.files ?? []));
              event.target.value = "";
            }} />
          <Upload size={20} aria-hidden="true" />
          <span><strong>{files.length ? "ضيف ملف تاني" : "ارفع التصميم"}</strong>
            <small>اختياري · PDF أو AI أو PSD أو صورة، لحد 20 ميجا</small></span>
        </label>
      )}
      <p role="status" className="muted">{busy || (files.length ? "الملف وصل، وهيتسجّل مع طلبك." : "أو ابعته على واتساب بعد ما تدوس «أكد على واتساب».")}</p>
      {error && <p role="alert" className="error">{error}</p>}
      {picked && files.some((file) => file.id === picked.id) && <ArtworkCheck file={picked.file} size={size} sides={sides} />}
    </div>
  );
}
