"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { StatusBadge, Skeleton } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/overlays";
import { StockTrendChart } from "@/components/charts";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, fmtDateTime, fmtQty } from "@/lib/utils";

export interface StockRow {
  material_id: string; material_code: string; description: string; category: string | null; stock_class: string; uom: string;
  opening_qty: number; receiving_qty: number; issuing_qty: number; transfer_in_qty: number; transfer_out_qty: number; adjustment_qty: number;
  current_qty: number; outstanding_fillup: number; min_stock: number | null; max_stock: number | null; safety_stock: number | null; reorder_point: number | null;
  avg_daily_consumption: number | null; days_of_stock: number | null; stock_status: string; last_updated: string | null; is_active: boolean;
}

const q = (k: keyof StockRow, label: string): ColumnDef<StockRow, unknown> => ({ accessorKey: k, header: label, meta: { align: "right" }, cell: (c) => fmtQty(c.getValue() as number) });

const columns: ColumnDef<StockRow, unknown>[] = [
  { accessorKey: "material_code", header: "Material", cell: (c) => <span className="font-mono text-xs font-semibold">{c.getValue() as string}</span> },
  { accessorKey: "description", header: "Description", cell: (c) => <span className="block max-w-72 truncate" title={c.getValue() as string}>{c.getValue() as string}</span> },
  { accessorKey: "uom", header: "UOM" },
  q("opening_qty", "Opening"), q("receiving_qty", "Receiving"), q("issuing_qty", "Issuing"), q("transfer_in_qty", "Trf In"), q("transfer_out_qty", "Trf Out"), q("adjustment_qty", "Adj"),
  { accessorKey: "current_qty", header: "Current", meta: { align: "right" }, cell: (c) => <span className="font-semibold">{fmtQty(c.getValue() as number)}</span> },
  q("outstanding_fillup", "Outst. FU"), q("min_stock", "Min"), q("max_stock", "Max"), q("avg_daily_consumption", "Avg/Day"),
  { accessorKey: "days_of_stock", header: "Days", meta: { align: "right" }, cell: (c) => (c.getValue() === null ? <span className="text-muted">N/A</span> : fmtQty(c.getValue() as number)) },
  { accessorKey: "stock_status", header: "Status", cell: (c) => <StatusBadge status={c.getValue() as string} /> },
  { accessorKey: "last_updated", header: "Last Updated", cell: (c) => <span className="text-xs text-muted">{fmtDateTime(c.getValue() as string)}</span> },
];

const FILTERS = [
  { key: "", label: "Semua" }, { key: "OUT_OF_STOCK", label: "Out of Stock" }, { key: "CRITICAL", label: "Critical" },
  { key: "LOW_STOCK", label: "Low Stock" }, { key: "NORMAL", label: "Normal" }, { key: "OVERSTOCK", label: "Overstock" },
];

interface Mv { occurred_at: string; movement_type: string; signed_qty: number; balance_after: number; ref_no: string | null }

export function StockTable({ rows, initialStatus, focusMaterial }: { rows: StockRow[]; initialStatus: string; focusMaterial: string | null }) {
  const [status, setStatus] = React.useState(initialStatus === "LOW" ? "LOW_STOCK" : initialStatus);
  const [detail, setDetail] = React.useState<StockRow | null>(() => rows.find((r) => r.material_id === focusMaterial) ?? null);
  const [trend, setTrend] = React.useState<{ day: string; closing_qty: number }[] | null>(null);
  const [moves, setMoves] = React.useState<Mv[] | null>(null);
  const counts = React.useMemo(() => rows.reduce<Record<string, number>>((a, r) => { a[r.stock_status] = (a[r.stock_status] ?? 0) + 1; return a; }, {}), [rows]);
  const data = React.useMemo(() => (status ? rows.filter((r) => r.stock_status === status || (initialStatus === "LOW" && status === "LOW_STOCK" && r.stock_status === "CRITICAL")) : rows), [rows, status, initialStatus]);

  React.useEffect(() => {
    if (!detail) return;
    setTrend(null); setMoves(null);
    const sb = supabaseBrowser();
    sb.rpc("get_stock_trend", { p_material: detail.material_id, p_days: 30 }).then(({ data }: { data: unknown }) => setTrend((data ?? []) as never));
    sb.from("stock_movements").select("occurred_at, movement_type, signed_qty, balance_after, ref_no").eq("material_id", detail.material_id)
      .order("occurred_at", { ascending: false }).limit(15).then(({ data }: { data: unknown }) => setMoves((data ?? []) as Mv[]));
  }, [detail]);

  return (
    <>
      <DataTable columns={columns} data={data} searchPlaceholder="Cari material code / deskripsi…" onRowClick={setDetail}
        emptyTitle="Belum ada material" emptyDescription="Tambahkan material di Material Master atau import Excel."
        rowClassName={(r) => (r.stock_status === "OUT_OF_STOCK" ? "bg-red-50/60 dark:bg-red-950/20" : r.stock_status === "CRITICAL" ? "bg-amber-50/50 dark:bg-amber-950/10" : undefined)}
        toolbar={<div className="flex flex-wrap gap-1">{FILTERS.map((f) => (
          <button key={f.key} onClick={() => setStatus(f.key)} className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", status === f.key ? "border-navy bg-navy text-white dark:border-accent dark:bg-accent dark:text-navy" : "border-border bg-surface hover:bg-surface-2")}>
            {f.label}{f.key && counts[f.key] ? <span className="ml-1 opacity-70">{counts[f.key]}</span> : null}
          </button>
        ))}</div>} />
      <Drawer open={!!detail} onOpenChange={(o) => !o && setDetail(null)} title={detail ? `${detail.material_code} — ${detail.description}` : ""} description={detail ? `${detail.category ?? "Uncategorized"} · ${detail.uom}` : undefined}>
        {detail && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[["Current", detail.current_qty], ["Safety", detail.safety_stock], ["ROP", detail.reorder_point], ["Max", detail.max_stock], ["Outstanding FU", detail.outstanding_fillup], ["Avg / day", detail.avg_daily_consumption]].map(([l, v]) => (
                <div key={l as string} className="rounded-md border border-border p-3"><div className="text-[10px] font-semibold uppercase text-muted">{l}</div><div className="mt-1 font-semibold num">{fmtQty(v as number, detail.uom)}</div></div>
              ))}
              <div className="rounded-md border border-border p-3"><div className="text-[10px] font-semibold uppercase text-muted">Days of stock</div><div className="mt-1 font-semibold">{detail.days_of_stock ?? "N/A"}</div></div>
              <div className="rounded-md border border-border p-3"><div className="text-[10px] font-semibold uppercase text-muted">Status</div><div className="mt-1"><StatusBadge status={detail.stock_status} /></div></div>
            </div>
            <div><h4 className="mb-2 text-sm font-semibold">Stock trend 30 hari (WH05)</h4><div className="h-56">{trend ? <StockTrendChart data={trend} uom={detail.uom} /> : <Skeleton className="h-full" />}</div></div>
            <div>
              <h4 className="mb-2 text-sm font-semibold">Pergerakan terakhir</h4>
              {!moves ? <Skeleton className="h-32" /> : moves.length === 0 ? <p className="text-sm text-muted">Belum ada pergerakan.</p> : (
                <table className="w-full text-xs"><tbody>{moves.map((m, i) => (
                  <tr key={i} className="border-b border-border"><td className="py-1.5 text-muted">{fmtDateTime(m.occurred_at)}</td><td>{m.movement_type.replaceAll("_", " ")}</td>
                    <td className={cn("text-right num font-medium", m.signed_qty < 0 ? "text-danger" : "text-success")}>{m.signed_qty > 0 ? "+" : ""}{fmtQty(m.signed_qty)}</td>
                    <td className="text-right num text-muted">{fmtQty(m.balance_after)}</td><td className="pl-3 font-mono">{m.ref_no}</td></tr>
                ))}</tbody></table>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}
