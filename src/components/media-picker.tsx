"use client";

import Image from "next/image";
import { ArrowLeft, ArrowRight, ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { imagePath } from "@/lib/product-image";
import { fitImage } from "@/lib/shrink-image";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxImageBytes = 3 * 1024 * 1024;
const uploadError = "تعذّر رفع الصورة. اختار الملف وحاول تاني.";

export type MediaPickerProps = {
  values: string[];
  onChange: (values: string[]) => void;
  scope: "catalog" | "settings";
  limit?: number;
  /** Automatic image SEO: uploads get a descriptive filename + Arabic
   * alt generated from the product slug/name, with no manual step. */
  seoSlug?: string;
  seoName?: string;
  onUpload?: (info: { id: string; alt?: string; filename?: string; index: number }) => void;
};

export function MediaPicker({
  values,
  onChange,
  scope,
  limit = 6,
  seoSlug,
  seoName,
  onUpload,
}: MediaPickerProps) {
  const hint = useId();
  const input = useRef<HTMLInputElement>(null);
  const replaceAt = useRef<number | undefined>(undefined);
  const active = useRef<XMLHttpRequest | null>(null);
  const notify = useRef(onChange);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  // Taking a picture out is taken back here, for as long as nothing else moved.
  const [removed, setRemoved] = useState<{ before: string[]; after: string; index: number }>();

  // A parent edit can change the callback without changing the images.
  useLayoutEffect(() => {
    notify.current = onChange;
  }, [onChange]);

  const reset = useCallback(() => {
    const pending = active.current;
    active.current = null;
    replaceAt.current = undefined;
    pending?.abort();
    setProgress(null);
    setError("");
  }, []);

  const selection = JSON.stringify(values);
  useLayoutEffect(() => reset, [reset, scope, limit, selection]);

  function choose(index?: number) {
    replaceAt.current = index;
    input.current?.click();
  }

  async function upload(chosen: File, index?: number) {
    reset();
    if (index === undefined && values.length >= limit)
      return setError("وصلت للحد الأقصى للصور. استبدل صورة أو احذفها الأول.");
    if (!chosen.size) return setError("الملف فاضي. اختار صورة تانية.");

    const xhr = new XMLHttpRequest();
    active.current = xhr;
    setProgress(0);
    let file = chosen;
    try {
      file = await fitImage(chosen, maxImageBytes, imageTypes);
    } catch {
      return fail("مقدرناش نفتح الصورة دي. احفظها JPG أو PNG وارفعها تاني.");
    }
    // Cancelled, or another picture was chosen, while this one was resized.
    if (active.current !== xhr) return;

    function fail(message: string) {
      if (active.current !== xhr) return;
      active.current = null;
      setProgress(null);
      setError(message);
    }

    xhr.upload.onprogress = (event) => {
      if (active.current === xhr && event.lengthComputable && event.total)
        setProgress(Math.floor((event.loaded * 100) / event.total));
    };
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => fail(uploadError);
    xhr.onload = () => {
      if (active.current !== xhr) return;
      const result: { id?: unknown; alt?: unknown; filename?: unknown; error?: unknown } | null = xhr.response;
      if (typeof result?.error === "string" && result.error.trim())
        return fail(result.error);
      if (
        xhr.status < 200 ||
        xhr.status >= 300 ||
        typeof result?.id !== "string" ||
        !result.id.trim()
      )
        return fail(uploadError);

      active.current = null;
      setProgress(null);
      const next = [...values];
      const at = index ?? next.length;
      next[at] = result.id;
      notify.current(next);
      onUpload?.({
        id: result.id,
        alt: typeof result.alt === "string" ? result.alt : undefined,
        filename: typeof result.filename === "string" ? result.filename : undefined,
        index: at,
      });
    };
    try {
      const kind = (index ?? values.length) === 0 ? "main" : "extra";
      const seo = seoSlug
        ? `&slug=${encodeURIComponent(seoSlug)}&name=${encodeURIComponent(seoName ?? "")}&kind=${kind}`
        : "";
      xhr.open("POST", `/api/v1/admin/media?scope=${scope}${seo}`);
      xhr.responseType = "json";
      xhr.timeout = 120_000;
      xhr.setRequestHeader("Content-Type", file.type);
      xhr.send(file);
    } catch {
      fail(uploadError);
    }
  }

  function move(from: number, to: number) {
    reset();
    const next = [...values];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  }

  function remove(index: number) {
    reset();
    const next = values.filter((_, position) => position !== index);
    setRemoved({ before: values, after: JSON.stringify(next), index });
    onChange(next);
  }

  return (
    <fieldset dir="rtl" className="stack" style={{ gap: 12 }}>
      <legend className="sr-only">الصور ({values.length} من {limit})</legend>
      <small id={hint} className="muted">
        {limit > 1 ? `أول صورة هي الغلاف. لحد ${limit} صور، ` : ""}ارفعها زي ما هي وإحنا بنصغّرها.
      </small>
      <input
        key={`${scope}:${limit}:${selection}`}
        ref={input}
        hidden
        type="file"
        aria-label="رفع صورة"
        accept={[...imageTypes, "image/heic", "image/heif"].join(",")}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void upload(file, replaceAt.current);
        }}
      />
      {progress !== null && (
        <div className="row" style={{ gap: 8 }}>
          <span role="status">
            {progress === 100
              ? "جاري معالجة الصورة…"
              : `جاري الرفع ${progress}٪`}
          </span>
          <progress aria-label="تقدّم رفع الصورة" max={100} value={progress} />
          <button type="button" className="text-link" onClick={reset}>
            إلغاء الرفع
          </button>
        </div>
      )}
      {error && (
        <div className="error row between" style={{ overflowWrap: "anywhere" }}>
          <span role="alert">{error}</span>
          <button
            type="button"
            className="text-link"
            onClick={() => setError("")}
          >
            إخفاء الرسالة
          </button>
        </div>
      )}
      {removed?.after === selection && (
        <p className="row" role="status" style={{ gap: 8 }}>
          <span>اتشالت الصورة رقم <bdi>{removed.index + 1}</bdi>.</span>
          <button type="button" className="text-link" onClick={() => { reset(); setRemoved(undefined); onChange(removed.before); }}>رجّعها</button>
        </p>
      )}
      <ul className="media-tiles">
        {values.map((value, index) => (
          <li key={values.indexOf(value) === index ? value : `${value}:${index}`}>
            <Image unoptimized src={imagePath(value)} alt={`الصورة رقم ${index + 1}`} width={200} height={150} />
            {index === 0 && limit > 1 && <span className="media-cover">الغلاف</span>}
            <span className="media-tools">
              {values.length > 1 && (
                <>
                  <button type="button" aria-label={`تقديم الصورة ${index + 1}`} title="تقديم" disabled={index === 0}
                    onClick={() => move(index, index - 1)}><ArrowRight size={16} aria-hidden /></button>
                  <button type="button" aria-label={`تأخير الصورة ${index + 1}`} title="تأخير" disabled={index === values.length - 1}
                    onClick={() => move(index, index + 1)}><ArrowLeft size={16} aria-hidden /></button>
                </>
              )}
              <button type="button" aria-label={`استبدال الصورة ${index + 1}`} title="استبدال" aria-describedby={hint}
                disabled={progress !== null} onClick={() => choose(index)}><RefreshCw size={16} aria-hidden /></button>
              <button type="button" aria-label={`إزالة الصورة ${index + 1}`} title="إزالة"
                onClick={() => remove(index)}><Trash2 size={16} aria-hidden /></button>
            </span>
          </li>
        ))}
        {values.length < limit && (
          <li>
            <button type="button" className="media-add" aria-describedby={hint} disabled={progress !== null} onClick={() => choose()}>
              <ImagePlus size={24} strokeWidth={1.7} aria-hidden />إضافة صورة
            </button>
          </li>
        )}
      </ul>
    </fieldset>
  );
}
