"use client";

import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { StatusBadge, Badge } from "@/components/ui/primitives";
import { fmtDateTime, fmtQty } from "@/lib/utils";

interface Row { id: string; transfer_no: string; transfer_date: string; status: string; has_discrepancy: boolean; driver_name: string | null; lube_stations: { code: string; name: string }; transfer_items: { qty: number; received_qty: number; uom: string }[] }

const sum = (r: Row, k: "qty" | "received_qty") => { const m = new Map<string, number>(); r.transfer_items.forEach((i) => m.set(i.uom, (m.get(i.uom) ?? 0) + Number(i[k]))); return [...m].map(([u, v]) => fmtQty(v, u)).join(" · "); };

const columns: ColumnDef<Row, unknown>[] = [
  { accessorKey: "transfer_no", header: "Transfer No", cell: (c) => <span className="font-mono text-xs font-semibold">{c.getValue() as string}</span> },
  { accessorKey: "transfer_date", header: "Tanggal", cell: (c) => <span className="text-xs">{fmtDateTime(c.getValue() as string)}</span> },
  { id: "ls", header: "Lube Station", accessorFn: (r) => `${r.lube_stations.code} · ${r.lube_stations.name}` },
  { id: "qty", header: "Qty", meta: { align: "right" }, accessorFn: (r) => sum(r, "qty") },
  { id: "rcv", header: "Received", meta: { align: "right" }, accessorFn: (r) => sum(r, "received_qty") },
  { accessorKey: "status", header: "Status", cell: (c) => <span className="flex gap-1"><StatusBadge status={c.getValue() as string} />{c.row.original.has_discrepancy && <Badge tone="danger">Selisih</Badge>}</span> },
];

export function TransferList({ rows }: { rows: Row[] }) {
  const router = useRouter();
  return <DataTable columns={columns} data={rows} onRowClick={(r) => router.push(`/transactions/transfer/${r.id}`)} searchPlaceholder="Cari transfer / lube station…" emptyTitle="Belum ada transfer" />;
}
