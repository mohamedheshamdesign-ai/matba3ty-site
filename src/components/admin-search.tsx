"use client";

// Search from the top of every dashboard page: type, arrow down, Enter.
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { searchAdmin, type AdminHit, type AdminSearchData } from "@/lib/admin-search";
import { AdminLink } from "./admin-link";

export function AdminSearch({ data, open }: { data: AdminSearchData; open: (hit: AdminHit) => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(false);
  const [wide, setWide] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const asked = useDeferredValue(query);
  const groups = useMemo(() => searchAdmin(data, asked), [data, asked]);
  const hits = groups.flatMap((group) => group.hits);
  const current = hits[Math.min(at, hits.length - 1)];
  const listed = shown && asked.trim().length > 1;

  useEffect(() => {
    if (!shown && !wide) return;
    const outside = (event: Event) => { if (!box.current?.contains(event.target as Node)) { setShown(false); setWide(false); } };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [shown, wide]);

  // The arrows can walk past the end of what the list shows.
  useEffect(() => { if (at) box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [at]);

  function choose(hit: AdminHit) {
    setQuery("");
    setShown(false);
    setWide(false);
    open(hit);
  }
  return (
    <div className="admin-jump" ref={box} data-open={wide || undefined}
      onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setShown(false); }}>
      <button type="button" className="admin-icon-button admin-jump-open" aria-expanded={wide} aria-label={wide ? "اقفل البحث" : "ابحث في الداشبورد"}
        onClick={() => { setWide(!wide); setShown(!wide); if (!wide) requestAnimationFrame(() => input.current?.focus()); }}>
        {wide ? <X size={18} aria-hidden /> : <Search size={18} aria-hidden />}
      </button>
      <label className="sr-only" htmlFor={`${id}-input`}>ابحث في الداشبورد</label>
      <input id={`${id}-input`} ref={input} type="search" role="combobox" autoComplete="off" value={query}
        placeholder="رقم طلب، عميل، موبايل، منتج…"
        aria-expanded={listed} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={listed && current ? `${id}-${hits.indexOf(current)}` : undefined}
        onFocus={() => setShown(true)}
        onChange={(event) => { setQuery(event.target.value); setAt(0); setShown(true); }}
        onKeyDown={(event) => {
          if (event.key === "Escape") { if (query) event.preventDefault(); setQuery(""); setShown(false); setWide(false); }
          if (!hits.length || event.nativeEvent.isComposing) return;
          if (event.key === "ArrowDown") { event.preventDefault(); setAt((Math.min(at, hits.length - 1) + 1) % hits.length); }
          if (event.key === "ArrowUp") { event.preventDefault(); setAt((Math.min(at, hits.length - 1) + hits.length - 1) % hits.length); }
          // Waits for the list of what is typed now, never the one before it.
          if (event.key === "Enter" && asked === query && current) { event.preventDefault(); choose(current); }
        }} />
      {listed && (
        <div className="admin-jump-list" id={`${id}-list`} role="listbox" aria-label="نتايج البحث">
          {groups.map((group) => (
            <div key={group.kind} role="group" aria-label={group.kind}>
              <span className="admin-jump-kind" aria-hidden="true">{group.kind}</span>
              {group.hits.map((hit) => (
                <AdminLink key={hit.key} id={`${id}-${hits.indexOf(hit)}`} role="option" aria-selected={hit === current} tabIndex={-1}
                  to={hit.place} go={() => choose(hit)}>
                  <bdi>{hit.title}</bdi>{hit.note && <small><bdi>{hit.note}</bdi></small>}
                </AdminLink>
              ))}
              {group.more > 0 && <p className="muted">و<bdi>{group.more}</bdi> كمان. اكتب أكتر عشان تضيّق.</p>}
            </div>
          ))}
          {!hits.length && <p className="muted">مفيش نتيجة. جرّب رقم الطلب أو موبايل العميل.</p>}
        </div>
      )}
      <span className="sr-only" role="status">{listed ? (hits.length ? `${hits.length} نتيجة` : "مفيش نتيجة") : ""}</span>
    </div>
  );
}
