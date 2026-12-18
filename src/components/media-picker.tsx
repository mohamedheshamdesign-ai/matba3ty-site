"use client";

import Image from "next/image";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { imagePath } from "@/lib/product-image";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];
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

  function upload(file: File, index?: number) {
    reset();
    if (index === undefined && values.length >= limit)
      return setError("وصلت للحد الأقصى للصور. استبدل صورة أو احذفها الأول.");
    if (!imageTypes.includes(file.type))
      return setError("اختار صورة بصيغة JPEG أو PNG أو WebP.");
    if (!file.size || file.size > 3 * 1024 * 1024)
      return setError("اختار صورة غير فارغة بحجم لحد ٣ ميجابايت.");

    const xhr = new XMLHttpRequest();
    active.current = xhr;
    setProgress(0);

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
    if (!window.confirm(`هل تريد إزالة الصورة رقم ${index + 1} من القائمة؟`))
      return;
    reset();
    onChange(values.filter((_, position) => position !== index));
  }

  return (
    <fieldset dir="rtl" className="stack" style={{ gap: 12 }}>
      <legend>
        الصور ({values.length} من {limit})
      </legend>
      <small id={hint} className="muted">
        <bdi dir="ltr">JPEG، PNG، WebP</bdi> بحد أقصى ٣ ميجابايت لكل صورة.
      </small>
      <input
        key={`${scope}:${limit}:${selection}`}
        ref={input}
        hidden
        type="file"
        aria-label="رفع صورة"
        accept={imageTypes.join(",")}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) upload(file, replaceAt.current);
        }}
      />
      {values.length < limit && (
        <button
          type="button"
          className="button secondary"
          aria-describedby={hint}
          disabled={progress !== null}
          onClick={() => choose()}
        >
          إضافة صورة
        </button>
      )}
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
      {values.map((value, index) => (
        <div
          key={values.indexOf(value) === index ? value : `${value}:${index}`}
          className="row"
          style={{
            gap: 8,
            borderBlockStart: "1px solid var(--line)",
            paddingBlockStart: 12,
          }}
        >
          <Image
            unoptimized
            src={imagePath(value)}
            alt={`الصورة رقم ${index + 1}`}
            width={80}
            height={80}
            style={{
              width: 80,
              height: 80,
              objectFit: "contain",
              borderRadius: "var(--control)",
            }}
          />
          <strong>الصورة {index + 1}</strong>
          {values.length > 1 && (
            <>
              <button
                type="button"
                className="button secondary"
                aria-label={`تقديم الصورة ${index + 1}`}
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
              >
                تقديم
              </button>
              <button
                type="button"
                className="button secondary"
                aria-label={`تأخير الصورة ${index + 1}`}
                disabled={index === values.length - 1}
                onClick={() => move(index, index + 1)}
              >
                تأخير
              </button>
            </>
          )}
          <button
            type="button"
            className="button secondary"
            aria-label={`استبدال الصورة ${index + 1}`}
            aria-describedby={hint}
            disabled={progress !== null}
            onClick={() => choose(index)}
          >
            استبدال
          </button>
          <button
            type="button"
            className="text-link"
            aria-label={`إزالة الصورة ${index + 1}`}
            onClick={() => remove(index)}
          >
            إزالة
          </button>
        </div>
      ))}
    </fieldset>
  );
}
