"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Upload } from "lucide-react";

export function DesignUpload({ orderNumber }: { orderNumber: string }) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setUploading(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(orderNumber)}/design`,
        { method: "POST", body: data },
      );
      const result = (await response.json()) as { ok?: boolean; error?: string; count?: number };
      if (!response.ok || !result.ok) {
        setError(result.error || "تعذر رفع الملفات");
        return;
      }
      setMessage(`تم رفع ${result.count ?? 1} ملف بنجاح.`);
      form.reset();
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-3">
      <label className="label" htmlFor="design-files">
        إرفاق ملفات التصميم
      </label>
      <input
        id="design-files"
        name="files"
        type="file"
        multiple
        className="field file:me-3 file:rounded file:border-0 file:bg-surface-muted file:px-3 file:py-1 file:text-xs file:font-medium file:text-brand"
        accept=".pdf,.ai,.eps,.psd,.png,.jpg,.jpeg,.tif,.tiff,.zip,.rar,.cdr"
      />
      <p className="hint">
        حتى 3 ملفات، 15 ميجابايت للملف. المسموح: PDF, AI, EPS, PSD, PNG, JPG,
        TIFF, ZIP, RAR, CDR. تُحفظ الملفات بشكل خاص.
      </p>
      {error && <p className="text-sm text-danger">{error}</p>}
      {message && <p className="text-sm text-success">{message}</p>}
      <button type="submit" className="btn-secondary" disabled={uploading}>
        {uploading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Upload className="size-4" aria-hidden />
        )}
        رفع الملفات
      </button>
    </form>
  );
}
