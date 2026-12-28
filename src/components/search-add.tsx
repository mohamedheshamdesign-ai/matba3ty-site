"use client";

// Pick from a long list without showing all of it: a short list is a row of
// "+ name" buttons, a long one gets a search box and a scrolling list. Used
// wherever the owner adds things to a product.
import { useId, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { foldSearchText } from "@/lib/discovery";
import { plainNumber } from "@/lib/number-input";

export type AddItem = { id: string; label: string; note?: string };
const SHORT = 8;

const words = (text: string) => foldSearchText(plainNumber(text)).split(/\s+/).filter(Boolean);
/** Every typed word must be somewhere in the item, in any order. */
export function findItems<T extends AddItem>(items: T[], query: string): T[] {
  const wanted = words(query);
  if (!wanted.length) return items;
  return items.filter((item) => {
    const text = foldSearchText(`${item.label} ${item.note ?? ""}`);
    return wanted.every((word) => text.includes(word));
  });
}

export function SearchAdd({ title, items, onAdd, onAddAll, placeholder = "ابحث واختار…", missing }: {
  title: string;
  items: AddItem[];
  onAdd: (id: string) => void;
  onAddAll?: () => void;
  placeholder?: string;
  /** What to do when nothing matches. */
  missing?: string;
}) {
  const [query, setQuery] = useState("");
  // A long list stays folded until the search box is in use.
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const name = useId();
  if (!items.length) return null;
  const long = items.length > SHORT || !!query;
  const found = findItems(items, query);
  const add = (id: string) => {
    onAdd(id);
    setQuery("");
    // The pressed button is gone now; keep the keyboard in the same place.
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("input, .sadd-list button")?.focus({ preventScroll: true }));
  };
  return (
    <div className="sadd" ref={root} role="group" aria-labelledby={name}
      onFocus={(event) => { if (event.target instanceof HTMLInputElement) setOpen(true); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
      <div className="sadd-head">
        <strong id={name}>{title}</strong>
        {onAddAll && items.length > 1 && !query && <button type="button" className="text-link" onClick={onAddAll}>ضيفهم كلهم ({items.length})</button>}
      </div>
      {long && (
        <label className="sadd-search">
          <Search size={18} aria-hidden />
          <span className="sr-only">{placeholder}</span>
          <input type="search" value={query} placeholder={placeholder} autoComplete="off"
            onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (query.trim() && found[0]) add(found[0].id);
            }} />
        </label>
      )}
      {(!long || open || !!query) && <div className="sadd-list" data-long={long || undefined}
        /* Keeps focus in the search box, so the list is not folded before the press lands. */
        onMouseDown={(event) => { if (long) event.preventDefault(); }}>
        {found.map((item) => (
          <button type="button" key={item.id} aria-label={`ضيف ${item.label}`} onClick={() => add(item.id)}>
            <Plus size={16} aria-hidden /><span>{item.label}</span>{long && item.note && <small>{item.note}</small>}
          </button>
        ))}
        {!found.length && <p role="status">مفيش «{query}» في القايمة. {missing}</p>}
      </div>}
    </div>
  );
}
