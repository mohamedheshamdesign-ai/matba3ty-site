"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreVertical } from "lucide-react";

export type RowMenuItem = {
  label: string;
  onSelect?: () => void;
  href?: string;
  danger?: boolean;
  disabled?: boolean;
};

/**
 * The one 3-dot menu beside every dashboard table row (owner direction
 * 2026-12-24: tables + «3 نقط جمب الحاجة», no popout editing). Full edit
 * opens a full page view; this menu only carries row actions.
 */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="row-menu" ref={root}>
      <button
        type="button"
        ref={button}
        className="row-menu-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreVertical size={22} aria-hidden />
      </button>
      {open && (
        <div className="row-menu-list" role="menu" aria-label={label}>
          {items.map((item) =>
            item.href ? (
              <a
                key={item.label}
                role="menuitem"
                href={item.href}
                target="_blank"
                rel="noreferrer"
                className={item.danger ? "danger" : undefined}
                onClick={() => setOpen(false)}
              >
                {item.label}
              </a>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={item.danger ? "danger" : undefined}
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** Full-page edit shell replacing popout editors: back button + title. */
export function EditPage({
  title,
  backLabel = "رجوع للجدول",
  onBack,
  children,
}: {
  title: string;
  backLabel?: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <section className="panel stack admin-edit-page" aria-label={title}>
      <div className="row between">
        <h2>{title}</h2>
        <button type="button" className="button secondary" onClick={onBack}>
          {backLabel}
        </button>
      </div>
      {children}
    </section>
  );
}
