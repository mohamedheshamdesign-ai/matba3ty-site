"use client";

// The picture beside one choice, for this product only. It opens the file
// picker on a press and is kept with the page, like every other cell.
import { ImagePlus, LoaderCircle } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { fitImage } from "@/lib/shrink-image";
import { ChoiceArt, choicePicture } from "./v2/choice-art";

const types = ["image/jpeg", "image/png", "image/webp"];
const maxBytes = 3 * 1024 * 1024;

export function ChoicePicture({ product, groupId, value, onSave }: {
  product: { slug: string; name: string };
  groupId: string;
  value: { id: string; label: string; image?: string };
  onSave: (image?: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  // The table can change while the file is on its way.
  const save = useRef(onSave);
  useLayoutEffect(() => { save.current = onSave; }, [onSave]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = value.image || choicePicture(groupId, value, product.slug);

  async function upload(chosen: File) {
    setError("");
    const moving = chosen.type === "image/gif";
    if (moving && chosen.size > maxBytes) return setError("الـGIF أكبر من 3 ميجا. صغّره وارفعه تاني.");
    setBusy(true);
    try {
      const file = moving ? chosen : await fitImage(chosen, maxBytes, types)
        .catch(() => { throw new Error("مقدرناش نفتح الصورة دي. احفظها JPG أو PNG وارفعها تاني."); });
      const query = new URLSearchParams({ scope: "catalog", kind: "choice", slug: product.slug, name: `${product.name}، ${value.label}` });
      const response = await fetch(`/api/v1/admin/media?${query}`, { method: "POST", headers: { "Content-Type": file.type }, body: file })
        .catch(() => undefined);
      const result: { id?: string; error?: string } | null = await response?.json().catch(() => null) ?? null;
      if (!response?.ok || !result?.id) throw new Error(result?.error || "الصورة ما اترفعتش. جرّب تاني.");
      save.current(result.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "الصورة ما اترفعتش. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="pc-picture">
      <button type="button" disabled={busy} aria-label={shown ? `غيّر صورة ${value.label}` : `ضيف صورة لـ${value.label}`}
        title={shown ? "غيّر الصورة" : "ضيف صورة"} onClick={() => input.current?.click()}>
        {shown ? <ChoiceArt groupId={groupId} value={value} productSlug={product.slug} /> : <ImagePlus size={20} strokeWidth={1.7} aria-hidden />}
        {busy && <span className="pc-picture-busy"><LoaderCircle size={20} aria-hidden /></span>}
      </button>
      <input ref={input} type="file" hidden aria-label={`ملف صورة ${value.label}`} accept={[...types, "image/gif", "image/heic", "image/heif"].join(",")}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void upload(file);
        }} />
      {busy && <span className="sr-only" role="status">بنرفع الصورة…</span>}
      {value.image && !busy && <button type="button" className="text-link" onClick={() => onSave(undefined)}
        aria-label={`رجّع الصورة الأصلية لـ${value.label}`}>رجّع الأصلية</button>}
      {error && <small role="alert" className="pc-picture-error">{error}</small>}
    </span>
  );
}
