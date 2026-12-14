"use client";
import { useEffect, useRef, useState } from "react";

type Metadata = { width: number; height: number; pages: number };
export function ArtworkCheck({
  file,
  size,
  sides,
}: {
  file: File;
  size?: { width: number; height: number };
  sides: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [meta, setMeta] = useState<Metadata>();
  const [warning, setWarning] = useState("");
  useEffect(() => {
    let active = true;
    let dispose = () => {};
    async function inspect() {
      const pdf = await import("pdfjs-dist");
      pdf.GlobalWorkerOptions.workerSrc = "/pdf-worker";
      const data = await file.arrayBuffer();
      if (!active) return;
      const task = pdf.getDocument({
        data,
        maxImageSize: 16000000,
        disableFontFace: true,
        useWasm: false,
      });
      dispose = () => {
        void task.destroy();
      };
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const view = page.getViewport({ scale: 1 });
      if (!active || !canvas.current) return;
      setMeta({
        width: Math.round((view.width * 25.4) / 72),
        height: Math.round((view.height * 25.4) / 72),
        pages: doc.numPages,
      });
      const viewport = page.getViewport({
        scale: 420 / Math.max(view.width, view.height),
      });
      canvas.current.width = viewport.width;
      canvas.current.height = viewport.height;
      await page.render({ canvas: canvas.current, viewport }).promise;
    }
    inspect().catch((err) => {
      if (active)
        setWarning(
          err.name === "PasswordException"
            ? "الملف محمي. صدّر نسخة بدون كلمة سر واستبدله."
            : "تعذّرت المعاينة. افتح الملف عندك وراجع الصفحات أو صدّر نسخة جديدة.",
        );
    });
    return () => {
      active = false;
      dispose();
    };
  }, [file]);
  const fit = (a: number, b: number) =>
    size &&
    [0, 6].some(
      (bleed) =>
        Math.abs(a - size.width - bleed) <= 1 &&
        Math.abs(b - size.height - bleed) <= 1,
    );
  return (
    <div className="file-check" role="status">
      <canvas
        ref={canvas}
        hidden={!meta || !!warning}
        aria-label="معاينة أول صفحة"
      />
      <div>
        {!meta && !warning && <p>بنقرأ أول صفحة على جهازك…</p>}
        {meta && (
          <>
            <p>
              عدد الصفحات {meta.pages} · أول صفحة{" "}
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
            {size &&
              !fit(meta.width, meta.height) &&
              !fit(meta.height, meta.width) && (
                <p className="notice">
                  مقاس أول صفحة مختلف عن اختيارك. راجع مقاس القص والزيادات.
                </p>
              )}
            {size && meta.pages !== sides && (
              <p className="notice">
                عدد الصفحات مختلف عن عدد الأوجه. راجع ترتيب التصميم.
              </p>
            )}
          </>
        )}
        {warning && <p className="notice">{warning}</p>}
        <small>
          القراءة مبدئية. الألوان والخطوط ودقة الصور وحدود القص محتاجة مراجعة
          قبل الاعتماد.
        </small>
      </div>
    </div>
  );
}
