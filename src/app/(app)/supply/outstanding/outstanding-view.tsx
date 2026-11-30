"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { StatusBadge, Badge } from "@/components/ui/primitives";
import { cn, fmtDate, fmtQty } from "@/lib/utils";

interface Row { fillup_item_id: string; fillup_id: string; fillup_no: string; status: string; vendor_code: string; vendor_name: string; material_code: string; description: string; uom: string; requested_qty: number; received_qty: number; outstanding_qty: number; due_date: string | null; age_days: number; is_sent_to_vendor: boolean; is_overdue: boolean }

const columns: ColumnDef<Row, unknown>[] = [
  { accessorKey: "fillup_no", header: "Fill Up", cell: (c) => <span className="font-mono text-xs font-semibold">{c.getValue() as string}</span> },
  { accessorKey: "vendor_code", header: "Vendor" },
  { accessorKey: "material_code", header: "Material", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
  { accessorKey: "description", header: "Description", cell: (c) => <span className="block max-w-60 truncate">{c.getValue() as string}</span> },
  { accessorKey: "requested_qty", header: "Requested", meta: { align: "right" }, cell: (c) => fmtQty(c.getValue() as number, c.row.original.uom) },
  { accessorKey: "received_qty", header: "Received", meta: { align: "right" }, cell: (c) => fmtQty(c.getValue() as number) },
  { accessorKey: "outstanding_qty", header: "Outstanding", meta: { align: "right" }, cell: (c) => <b>{fmtQty(c.getValue() as number, c.row.original.uom)}</b> },
  { accessorKey: "due_date", header: "Due", cell: (c) => <span className={cn(c.row.original.is_overdue && "font-semibold text-danger")}>{fmtDate(c.getValue() as string)}</span> },
  { accessorKey: "age_days", header: "Age", meta: { align: "right" }, cell: (c) => `${c.getValue()} hr` },
  { accessorKey: "is_sent_to_vendor", header: "Ke vendor", cell: (c) => (c.getValue() ? <Badge tone="info">Sudah dikirim</Badge> : <Badge tone="warning">Belum dikirim</Badge>) },
  { accessorKey: "status", header: "Status", cell: (c) => <StatusBadge status={c.getValue() as string} /> },
];

export function OutstandingView({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [group, setGroup] = React.useState<"line" | "vendor" | "material">("line");
  const summary = React.useMemo(() => {
    const m = new Map<string, { key: string; label: string; uom: string; qty: number; lines: number; overdue: number }>();
    for (const r of rows) {
      const k = (group === "vendor" ? r.vendor_code : r.material_code) + "|" + r.uom;
      const e = m.get(k) ?? { key: k, label: group === "vendor" ? `${r.vendor_code} · ${r.vendor_name}` : `${r.material_code} · ${r.description}`, uom: r.uom, qty: 0, lines: 0, overdue: 0 };
      e.qty += Number(r.outstanding_qty); e.lines++; if (r.is_overdue) e.overdue++; m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.qty - a.qty);
  }, [rows, group]);
  const tabs = (
    <div className="flex gap-1">{([["line", "Per Fill Up line"], ["vendor", "Per vendor"], ["material", "Per material"]] as const).map(([k, l]) => (
      <button key={k} onClick={() => setGroup(k)} className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", group === k ? "border-navy bg-navy text-white dark:bg-accent dark:text-navy" : "border-border")}>{l}</button>
    ))}</div>
  );
  if (group === "line") return <DataTable columns={columns} data={rows} toolbar={tabs} onRowClick={(r) => router.push(`/supply/fillup/${r.fillup_id}`)} emptyTitle="Tidak ada outstanding" rowClassName={(r) => (r.is_overdue ? "bg-red-50/50 dark:bg-red-950/20" : undefined)} />;
  return (
    <div>
      <div className="flex justify-end border-b border-border p-3">{tabs}</div>
      <table className="w-full text-sm"><thead className="bg-surface-2 text-[11px] uppercase text-muted"><tr><th className="px-3 py-2 text-left">{group === "vendor" ? "Vendor" : "Material"}</th><th className="px-3 py-2 text-right">Outstanding</th><th className="px-3 py-2 text-right">Lines</th><th className="px-3 py-2 text-right">Overdue</th></tr></thead>
        <tbody>{summary.map((s) => <tr key={s.key} className="border-b border-border"><td className="px-3 py-2">{s.label}</td><td className="px-3 py-2 text-right font-semibold num">{fmtQty(s.qty, s.uom)}</td><td className="px-3 py-2 text-right">{s.lines}</td><td className={cn("px-3 py-2 text-right", s.overdue && "font-semibold text-danger")}>{s.overdue}</td></tr>)}</tbody></table>
    </div>
  );
}
