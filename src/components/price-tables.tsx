"use client";

import { type Ref, useImperativeHandle, useRef, useState } from "react";
import { isPriceApproved } from "@/lib/approved-prices";
import { api } from "@/lib/client";
import type { ShopConfig } from "@/lib/schema";
import { RowMenu } from "./row-menu";
import { plainNumber } from "@/lib/number-input";
import { ask } from "./confirm-dialog";
import type { EditorGuard } from "./admin";

type PriceTable = ShopConfig["priceTables"][number];

/**
 * Owner workbook price grids (2026-12-24): Excel-like tables with inline
 * cell editing. Every value stays preliminary until Mohamed approves the
 * product price in the price centre; editing a cell never publishes an
 * approved price by itself.
 */
export function PriceTablesEditor({
  config,
  version,
  busy,
  action,
  editorGuard,
}: {
  editorGuard: Ref<EditorGuard>;
  config: ShopConfig;
  version: string;
  busy: boolean;
  action: (operation: () => Promise<unknown>, message?: string) => Promise<void>;
}) {
  const [tables, setTables] = useState<PriceTable[]>(() =>
    structuredClone(config.priceTables),
  );
  const [selectedId, setSelectedId] = useState(config.priceTables[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const dirty = JSON.stringify(tables) !== JSON.stringify(config.priceTables);
  const saved = useRef(false);
  useImperativeHandle(editorGuard, (): EditorGuard => ({
    version, changed: () => !saved.current && dirty,
  }), [version, dirty]);
  const selected = tables.find((table) => table.id === selectedId) ?? tables[0];
  const visible = tables.filter((table) =>
    table.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  function patchCell(tableId: string, rowIndex: number, cellIndex: number, value: string) {
    saved.current = false;
    setTables((current) =>
      current.map((table) =>
        table.id !== tableId
          ? table
          : {
              ...table,
              rows: table.rows.map((row, r) =>
                r !== rowIndex
                  ? row
                  : {
                      ...row,
                      cells: row.cells.map((cell, c) => (c === cellIndex ? value : cell)),
                    },
              ),
            },
      ),
    );
  }

  const approved = (slug: string) => {
    const product = config.products.find((item) => item.slug === slug);
    return !!product && isPriceApproved(product, config.settings);
  };

  return (
    <section className="stack" aria-label="أسعار ملف الإكسل">
      <div className="panel stack">
        <h2>جداول أسعار ملفك ({tables.length} جدول)</h2>
        <p>
          الجداول دي من ملف الإكسل اللي رفعته، وكل أسعارها{" "}
          <strong>مبدئية</strong> لحد ما تعتمد سعر المنتج من «مراجعة الأسعار».
          عدّل أي خلية زي الإكسل وبعدين احفظ. سعر الكروت والفلاير الأساسي
          بييجي من بيانات المنتج نفسه وبيظهر هو هو في كل حتة.
        </p>
        <label className="field">
          بحث في الجداول
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="فلاير، منيوهات، روشتات، فولدرات…"
          />
        </label>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>الجدول</th>
                <th>المنتج المرتبط</th>
                <th>الصفوف</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((table) => (
                <tr key={table.id} aria-current={selected?.id === table.id || undefined}>
                  <td data-label="الجدول">
                    <strong>{table.name}</strong>
                    {table.note && (
                      <>
                        <br />
                        <small>{table.note}</small>
                      </>
                    )}
                  </td>
                  <td data-label="المنتج المرتبط">{table.productSlug || "—"}</td>
                  <td data-label="الصفوف">{table.rows.length}</td>
                  <td data-label="الحالة">
                    <span className="pm-status">{approved(table.productSlug) ? "سعر المنتج معتمد" : "سعر مبدئي للاعتماد"}</span>
                  </td>
                  <td data-label="إجراءات">
                    <RowMenu
                      label={`إجراءات جدول ${table.name}`}
                      items={[
                        { label: "فتح الجدول والتعديل", onSelect: () => setSelectedId(table.id) },
                        ...(table.productSlug
                          ? [{ label: "معاينة المنتج في المتجر", href: `/products/${table.productSlug}` }]
                          : []),
                        {
                          label: "نسخ الجدول",
                          onSelect: () => {
                            const copy = structuredClone(table);
                            copy.id = `${table.id}-copy-${crypto.randomUUID().slice(0, 4)}`;
                            copy.name = `${table.name} (نسخة)`;
                            setTables([...tables, copy]);
                            setSelectedId(copy.id);
                          },
                        },
                        {
                          label: "حذف الجدول",
                          danger: true,
                          onSelect: async () => {
                            if (!(await ask({ title: `تحذف جدول «${table.name}»؟`, yes: "احذف الجدول", danger: true }))) return;
                            setTables(tables.filter((item) => item.id !== table.id));
                          },
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && <p role="status">مفيش جداول مطابقة لبحثك.</p>}
      </div>

      {selected && (
        <div className="panel stack">
          <div className="row between">
            <h2>{selected.name}</h2>
            <span className="pm-status">{approved(selected.productSlug) ? "سعر المنتج معتمد" : "أسعار مبدئية — الاعتماد من «مراجعة الأسعار»"}</span>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table price-table-grid">
              <thead>
                <tr>
                  <th>المقاس / النوع</th>
                  {selected.columns.map((column) => (
                    <th key={column}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {selected.rows.map((row, rowIndex) => (
                  <tr key={`${row.label}-${rowIndex}`}>
                    <td>
                      <strong>{row.label}</strong>
                    </td>
                    {selected.columns.map((column, cellIndex) => (
                      <td key={column}>
                        <input
                          className="cell-input"
                          inputMode="decimal"
                          aria-label={`${selected.name} — ${row.label} — ${column} بالجنيه`}
                          value={row.cells[cellIndex] ?? ""}
                          placeholder="—"
                          onChange={(event) =>
                            patchCell(selected.id, rowIndex, cellIndex, plainNumber(event.target.value))
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>الخلية الفاضية يعني السعر مش موجود في الملف. الأسعار بالجنيه.</small>
        </div>
      )}

      <div className="row between">
        <span role="status">
          {dirty ? "فيه تعديلات لسه ما اتحفظتش." : "كل التعديلات محفوظة."}
        </span>
        <button
          type="button"
          className="button"
          disabled={busy || !dirty}
          onClick={() =>
            void action(
              async () => {
                await api("admin", { section: "priceTables", value: tables, version }, "PATCH");
                saved.current = true;
              },
              "اتحفظت جداول الأسعار. لسه مبدئية لحد الاعتماد.",
            )
          }
        >
          حفظ جداول الأسعار
        </button>
      </div>
    </section>
  );
}
