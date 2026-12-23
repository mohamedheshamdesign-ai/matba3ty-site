"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

// Dashboard popup shell (owner UX 2026-12-21): every popup has a visible
// X in the top corner, Esc and click-outside close it, and closing with
// unsaved changes asks «حفظ التغييرات؟» — حفظ / خروج من غير حفظ / إلغاء.
export function AdminModal({
  label, wide, className, isDirty, onSave, onClose, children,
}: {
  label: string;
  wide?: boolean;
  className?: string;
  /** Explicit dirty check; when omitted, any input/change inside counts. */
  isDirty?: () => boolean;
  /** Save handler; return false to keep the popup open (e.g. validation). */
  onSave?: () => boolean | void | Promise<boolean | void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [prompt, setPrompt] = useState(false);
  const [saving, setSaving] = useState(false);
  const touched = useRef(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const dirty = () => (isDirty ? isDirty() : touched.current);
  const requestClose = () => {
    if (saving) return;
    if (dirty()) setPrompt(true);
    else onClose();
  };
  const requestCloseRef = useRef(requestClose);
  const promptRef = useRef(prompt);
  useEffect(() => {
    requestCloseRef.current = requestClose;
    promptRef.current = prompt;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    const focusables = () => {
      const promptBox = box?.querySelector<HTMLElement>(".admin-modal-prompt-card");
      const root = promptRef.current && promptBox ? promptBox : box;
      return root ? [...root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter((el) => el.offsetParent !== null) : [];
    };
    // Initial focus inside the popup (first field, else the close X).
    (focusables().find((el) => el.tagName === "INPUT" || el.tagName === "TEXTAREA") ??
      focusables()[0])?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        const items = focusables();
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (promptRef.current) setPrompt(false);
      else requestCloseRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, []);

  async function saveAndClose() {
    setSaving(true);
    try {
      if (onSave) {
        if ((await onSave()) === false) { setPrompt(false); return; }
      } else {
        boxRef.current?.querySelector("form")?.requestSubmit();
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="admin-modal-backdrop"
      onClick={(event) => { if (event.target === event.currentTarget) requestClose(); }}
    >
      <div
        ref={boxRef}
        className={`admin-modal${wide ? " admin-modal-wide" : ""}${className ? ` ${className}` : ""}`}
        role="dialog" aria-modal="true" aria-label={label}
        onInput={() => { touched.current = true; }}
        onChange={() => { touched.current = true; }}
      >
        <button
          type="button" className="admin-modal-close" aria-label="إغلاق"
          onClick={requestClose}
        >
          <X size={22} aria-hidden="true" />
        </button>
        {children}
        {prompt && (
          <div className="admin-modal-prompt" role="alertdialog" aria-modal="true" aria-label="حفظ التغييرات؟">
            <div className="admin-modal-prompt-card stack">
              <h2>حفظ التغييرات؟</h2>
              <p>غيّرت حاجات ولسه ما اتحفظتش. تحفظ اللي اتعمل ولا تخرج من غير حفظ؟</p>
              <div className="row">
                <button type="button" className="button" disabled={saving} onClick={saveAndClose}>
                  {saving ? "جاري الحفظ…" : "حفظ"}
                </button>
                <button type="button" className="button secondary" disabled={saving} onClick={onClose}>
                  خروج من غير حفظ
                </button>
                <button type="button" className="button secondary" disabled={saving} autoFocus onClick={() => setPrompt(false)}>
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
