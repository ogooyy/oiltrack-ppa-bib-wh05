"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Download } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button } from "@/components/ui/primitives";
import { useRealtime } from "@/components/layout/realtime";
import { fmtQty, fmtDate, fmtDateTime } from "@/lib/utils";

export interface CurRow { id: string; pat: string; description: string; vendor: string; uom: string | null; satuan: string; min: number; cur: number; package_qty: number | null }
export interface RecapRow { key: string; date: string; shift: number; pat: string; description: string; vendor: string; satuan: string; awal: number; in: number; out: number; akhir: number; active: boolean }

const q = (v: number) => <span className="num">{fmtQty(v)}</span>;

function csv(name: string, head: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => { const s = String(v ?? ""); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(["﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

export function StockView({ mode, current, recap }: { mode: "current" | "daily" | "shift"; current?: CurRow[]; recap?: RecapRow[] }) {
  const { status, lastSynced } = useRealtime();
  const [onlyActive, setOnlyActive] = React.useState(false);
  const live = <span className="flex items-center gap-2 text-xs text-muted"><span className={`size-2 rounded-full ${status === "connected" ? "bg-success" : "bg-warning"}`} />{status === "connected" ? "Live" : "Menyambung ulang…"}{lastSynced ? ` · ${fmtDateTime(lastSynced.toISOString())}` : ""}</span>;

  if (mode === "current") {
    const cols: ColumnDef<CurRow, unknown>[] = [
      { accessorKey: "pat", header: "Material", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
      { accessorKey: "description", header: "Deskripsi" },
      { accessorKey: "vendor", header: "Vendor" },
      { accessorKey: "uom", header: "Kemasan", cell: (c) => <span className="text-xs">{c.row.original.uom ?? "-"}{c.row.original.package_qty ? ` @${fmtQty(c.row.original.package_qty)}` : ""}</span> },
      { accessorKey: "cur", header: "Stok", cell: (c) => <span className="num font-semibold">{fmtQty(c.getValue() as number)}</span> },
      { accessorKey: "satuan", header: "Satuan" },
      { id: "coli", header: "≈ Kemasan", accessorFn: (r) => (r.package_qty ? r.cur / r.package_qty : null), cell: (c) => (c.getValue() == null ? "-" : q(c.getValue() as number)) },
      { accessorKey: "min", header: "Min", cell: (c) => q(c.getValue() as number) },
      { id: "st", header: "Status", accessorFn: (r) => (r.cur <= 0 ? "STOK NOL" : r.cur < r.min ? "KURANG" : "AMAN"),
        cell: (c) => <Badge tone={c.getValue() === "AMAN" ? "success" : c.getValue() === "KURANG" ? "warning" : "danger"}>{c.getValue() as string}</Badge> },
    ];
    return <DataTable columns={cols} data={current ?? []} pageSize={100} searchPlaceholder="Cari material / vendor…"
      toolbar={<div className="flex items-center gap-3">{live}<Button size="sm" variant="outline" onClick={() => csv("stok-terkini.csv", ["Material", "Deskripsi", "Vendor", "Stok", "Satuan", "Min"], (current ?? []).map((r) => [r.pat, r.description, r.vendor, r.cur, r.satuan, r.min]))}><Download /> CSV</Button></div>} />;
  }
  const data = (recap ?? []).filter((r) => !onlyActive || r.active);
  const cols: ColumnDef<RecapRow, unknown>[] = [
    { accessorKey: "date", header: "Tanggal", cell: (c) => fmtDate(c.getValue() as string) },
    ...(mode === "shift" ? [{ accessorKey: "shift", header: "Shift", cell: (c) => `Shift ${c.getValue()}` } as ColumnDef<RecapRow, unknown>] : []),
    { accessorKey: "pat", header: "Material", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
    { accessorKey: "description", header: "Deskripsi" },
    { accessorKey: "vendor", header: "Vendor" },
    { accessorKey: "awal", header: "Stok awal", cell: (c) => q(c.getValue() as number) },
    { accessorKey: "in", header: "IN", cell: (c) => <span className={`num ${(c.getValue() as number) ? "font-semibold text-success" : "text-muted"}`}>{fmtQty(c.getValue() as number)}</span> },
    { accessorKey: "out", header: "OUT", cell: (c) => <span className={`num ${(c.getValue() as number) ? "font-semibold text-danger" : "text-muted"}`}>{fmtQty(c.getValue() as number)}</span> },
    { accessorKey: "akhir", header: "Stok akhir", cell: (c) => <span className="num font-semibold">{fmtQty(c.getValue() as number)}</span> },
    { accessorKey: "satuan", header: "Satuan" },
  ];
  return <DataTable columns={cols} data={data} pageSize={100} searchPlaceholder="Cari material / vendor / tanggal…" rowClassName={(r) => (r.active ? undefined : "text-muted")}
    toolbar={<div className="flex flex-wrap items-center gap-3">{live}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} /> Hanya yang ada transaksi</label>
      <Button size="sm" variant="outline" onClick={() => csv(`rekap-stok-${mode}.csv`, ["Tanggal", ...(mode === "shift" ? ["Shift"] : []), "Material", "Deskripsi", "Vendor", "Awal", "IN", "OUT", "Akhir", "Satuan"],
        data.map((r) => [r.date, ...(mode === "shift" ? [r.shift] : []), r.pat, r.description, r.vendor, r.awal, r.in, r.out, r.akhir, r.satuan]))}><Download /> CSV</Button></div>} />;
}
