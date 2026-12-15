"use client";

import * as React from "react";
import {
  useReactTable, getCoreRowModel, getSortedRowModel, getFilteredRowModel, getPaginationRowModel,
  flexRender, type ColumnDef, type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, EmptyState, Input } from "./primitives";

/** Columns with meta.pin = "right" stay visible while the table scrolls sideways (row actions). */
const PIN_RIGHT = "sticky right-0 z-[1] bg-surface shadow-[-1px_0_0_var(--border)]";

export function DataTable<T>({ columns, data, searchPlaceholder = "Cari…", toolbar, pageSize = 25, onRowClick, emptyTitle = "Belum ada data", emptyDescription, initialSort, maxHeight = "70vh", rowClassName }: {
  columns: ColumnDef<T, unknown>[]; data: T[]; searchPlaceholder?: string; toolbar?: React.ReactNode; pageSize?: number;
  onRowClick?: (row: T) => void; emptyTitle?: string; emptyDescription?: string; initialSort?: SortingState; maxHeight?: string;
  rowClassName?: (row: T) => string | undefined;
}) {
  const [sorting, setSorting] = React.useState<SortingState>(initialSort ?? []);
  const [globalFilter, setGlobalFilter] = React.useState("");
  const table = useReactTable({
    data, columns, state: { sorting, globalFilter },
    onSortingChange: setSorting, onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
  });
  const rows = table.getRowModel().rows;
  const total = table.getFilteredRowModel().rows.length;
  const { pageIndex } = table.getState().pagination;

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3 no-print">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={globalFilter} onChange={(e) => setGlobalFilter(e.target.value)} placeholder={searchPlaceholder} className="h-9 pl-9" />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">{toolbar}</div>
      </div>
      <div className="overflow-auto scroll-thin" style={{ maxHeight }}>
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-surface">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const sort = h.column.getIsSorted();
                  const can = h.column.getCanSort();
                  const meta = h.column.columnDef.meta as { align?: string; pin?: "right" } | undefined;
                  const align = meta?.align;
                  return (
                    <th key={h.id} className={cn("eyebrow whitespace-nowrap border-b border-rule px-3 py-2 text-left font-medium text-muted", align === "right" && "text-right", meta?.pin === "right" && PIN_RIGHT)}>
                      {h.isPlaceholder ? null : can ? (
                        <button type="button" onClick={h.column.getToggleSortingHandler()} className={cn("inline-flex cursor-pointer items-center gap-1 uppercase hover:text-foreground", align === "right" && "flex-row-reverse")}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sort === "asc" ? <ArrowUp className="size-3" /> : sort === "desc" ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} onClick={onRowClick ? () => onRowClick(r.original) : undefined}
                className={cn("group border-b border-border transition-colors last:border-0 hover:bg-surface-2", onRowClick && "cursor-pointer", rowClassName?.(r.original))}>
                {r.getVisibleCells().map((c) => {
                  const meta = c.column.columnDef.meta as { align?: string; pin?: "right" } | undefined;
                  const align = meta?.align;
                  return <td key={c.id} className={cn("whitespace-nowrap px-3 py-2", align === "right" && "text-right num", meta?.pin === "right" && cn(PIN_RIGHT, "py-1.5 group-hover:bg-surface-2"))}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <EmptyState title={globalFilter ? "Tidak ada hasil" : emptyTitle} description={globalFilter ? `Tidak ada data yang cocok dengan “${globalFilter}”.` : emptyDescription} />}
      </div>
      {total > 0 && (
        <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted no-print">
          <span className="num">{total.toLocaleString("id-ID")} baris · hal {pageIndex + 1}/{Math.max(table.getPageCount(), 1)}</span>
          <div className="flex gap-1">
            <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} aria-label="Sebelumnya"><ChevronLeft /></Button>
            <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} aria-label="Berikutnya"><ChevronRight /></Button>
          </div>
        </div>
      )}
    </div>
  );
}
