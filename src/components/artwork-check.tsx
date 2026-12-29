"use client";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";

type Dimensions = { width: number; height: number };
type PrintOptions = {
  size?: Dimensions;
  /** Printed sides, when the product asks for them. */
  sides?: number;
};

export function ArtworkCheck({
  file,
  size,
  sides,
}: PrintOptions & { file: File }) {
  const [source, setSource] = useState<{
    file: File;
    doc?: PDFDocumentProxy;
    warning?: string;
  }>({ file });
  if (source.file !== file) setSource({ file });

  useEffect(() => {
    let active = true;
    let task: PDFDocumentLoadingTask | undefined;
    async function load() {
      const pdf = await import("pdfjs-dist");
      if (!active) return;
      pdf.GlobalWorkerOptions.workerSrc = "/pdf-worker";
      const data = await file.arrayBuffer();
      if (!active) return;
      task = pdf.getDocument({
        data,
        maxImageSize: 16000000,
        disableFontFace: true,
        useWasm: false,
      });
      const doc = await task.promise;
      if (active) setSource({ file, doc });
    }
    load().catch((err) => {
      if (!active) return;
      setSource({
        file,
        warning:
          err?.name === "PasswordException"
            ? "الملف محمي. صدّر نسخة بدون كلمة سر واستبدله."
            : "تعذّرت المعاينة. افتح الملف عندك وراجع الصفحات أو صدّر نسخة جديدة.",
      });
    });
    return () => {
      active = false;
      void task?.destroy();
    };
  }, [file]);

  return (
    <div className="file-check">
      {source.doc ? (
        <PagePreview doc={source.doc} size={size} sides={sides} />
      ) : (
        <p role="status" className={source.warning ? "notice" : undefined}>
          {source.warning || "بنفتح الملف على جهازك…"}
        </p>
      )}
    </div>
  );
}

function PagePreview({
  doc,
  size,
  sides,
}: PrintOptions & { doc: PDFDocumentProxy }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [{ number, meta, failed }, setPage] = useState<{
    number: number;
    meta?: Dimensions;
    failed?: boolean;
  }>({ number: 1 });
  const pages = doc.numPages;
  const label = `الصفحة ${number} من ${pages}`;

  useEffect(() => {
    const target = canvas.current;
    let active = true;
    let render: RenderTask | undefined;
    async function preview() {
      const page = await doc.getPage(number);
      if (!active || !target || target !== canvas.current) return;
      const view = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: 420 / Math.max(view.width, view.height),
      });
      target.width = viewport.width;
      target.height = viewport.height;
      render = page.render({ canvas: target, viewport });
      await render.promise;
      render = undefined;
      if (!active || target !== canvas.current) return;
      const meta = {
        width: Math.round((view.width * 25.4) / 72),
        height: Math.round((view.height * 25.4) / 72),
      };
      setPage((current) =>
        current.number === number ? { number, meta } : current,
      );
    }
    preview().catch(() => {
      render = undefined;
      if (!active || target !== canvas.current) return;
      setPage((current) =>
        current.number === number ? { number, failed: true } : current,
      );
    });
    return () => {
      active = false;
      render?.cancel();
    };
  }, [doc, number]);

  const fit = (a: number, b: number) =>
    size &&
    [0, 6].some(
      (bleed) =>
        Math.abs(a - size.width - bleed) <= 1 &&
        Math.abs(b - size.height - bleed) <= 1,
    );
  return (
    <>
      <canvas
        key={number}
        ref={canvas}
        hidden={!meta}
        role="img"
        aria-label={`معاينة ${label}`}
      />
      <div>
        <div role="status" aria-atomic="true">
          <strong>{label}</strong>
          {failed ? (
            <p className="notice">
              تعذّرت معاينة الصفحة دي. راجعها في الملف الأصلي.
            </p>
          ) : meta ? (
            <p>
              <bdi dir="ltr">
                {meta.width} × {meta.height}
              </bdi>{" "}
              مم ·{" "}
              {meta.width === meta.height
                ? "مربعة"
                : meta.width > meta.height
                  ? "أفقية"
                  : "رأسية"}
            </p>
          ) : (
            <p>بنجهّز معاينة الصفحة…</p>
          )}
          {size &&
            meta &&
            !fit(meta.width, meta.height) &&
            !fit(meta.height, meta.width) && (
              <p className="notice">
                مقاس الصفحة دي <bdi dir="ltr">{meta.width} × {meta.height}</bdi> مم، واختيارك <bdi dir="ltr">{size.width} × {size.height}</bdi> مم. راجع مقاس القص والزيادات.
              </p>
            )}
          {sides !== undefined && pages !== sides && (
            <p className="notice">
              الملف فيه {pages === 1 ? "صفحة واحدة" : pages === 2 ? "صفحتين" : pages <= 10 ? `${pages} صفحات` : `${pages} صفحة`}، وانت مختار {sides === 1 ? "وش واحد" : "وش وضهر"}. راجع الاختيار أو الملف.
            </p>
          )}
        </div>
        {pages > 1 && (
          <div
            className="page-controls"
            role="group"
            aria-label="تصفّح صفحات الملف"
          >
            <button
              type="button"
              aria-label="الصفحة السابقة"
              disabled={number === 1}
              onClick={() => setPage({ number: number - 1 })}
            >
              السابقة
            </button>
            <button
              type="button"
              aria-label="الصفحة التالية"
              disabled={number === pages}
              onClick={() => setPage({ number: number + 1 })}
            >
              التالية
            </button>
          </div>
        )}
        <small>
          المقاس للصفحة المعروضة بس. المعاينة مبدئية ومش اعتماد للطباعة.
          الألوان والخطوط ودقة الصور وحدود القص محتاجة مراجعة.
        </small>
      </div>
    </>
  );
}
