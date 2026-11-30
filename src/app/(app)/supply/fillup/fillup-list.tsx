"use client";

import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { StatusBadge, Badge } from "@/components/ui/primitives";
import { fmtDate, fmtQty, todayWita } from "@/lib/utils";

interface Row { id: string; fillup_no: string | null; request_date: string; eta_date: string | null; priority: string; status: string; approval_status: string; email_status: string; fulfillment_status: string; vendors: { code: string; name: string }; fillup_items: { requested_qty: number; received_qty: number; cancelled_qty: number; uom: string }[] }

const outst = (r: Row) => {
  const m = new Map<string, number>();
  for (const i of r.fillup_items) m.set(i.uom, (m.get(i.uom) ?? 0) + Number(i.requested_qty) - Number(i.received_qty) - Number(i.cancelled_qty));
  return [...m.entries()].filter(([, v]) => v > 0).map(([u, v]) => fmtQty(v, u)).join(" · ") || "0";
};

const columns: ColumnDef<Row, unknown>[] = [
  { accessorKey: "fillup_no", header: "Fill Up No", cell: (c) => <span className="font-mono text-xs font-semibold">{(c.getValue() as string) ?? "DRAFT"}</span> },
  { id: "vendor", header: "Vendor", accessorFn: (r) => r.vendors?.code },
  { accessorKey: "request_date", header: "Request", cell: (c) => fmtDate(c.getValue() as string) },
  { accessorKey: "eta_date", header: "ETA", cell: (c) => { const v = c.getValue() as string | null; const late = v && v < todayWita() && !["FULLY_RECEIVED", "CLOSED"].includes(c.row.original.status); return <span className={late ? "font-semibold text-danger" : ""}>{fmtDate(v)}{late && " · OVERDUE"}</span>; } },
  { accessorKey: "priority", header: "Priority", cell: (c) => <Badge tone={c.getValue() === "URGENT" ? "danger" : c.getValue() === "HIGH" ? "warning" : "neutral"}>{c.getValue() as string}</Badge> },
  { accessorKey: "status", header: "Status", cell: (c) => <StatusBadge status={c.getValue() as string} /> },
  { accessorKey: "email_status", header: "Email", cell: (c) => <StatusBadge status={c.getValue() as string} /> },
  { id: "outst", header: "Outstanding", accessorFn: outst, meta: { align: "right" } },
];

export function FillupList({ rows }: { rows: Row[] }) {
  const router = useRouter();
  return <DataTable columns={columns} data={rows} onRowClick={(r) => router.push(`/supply/fillup/${r.id}`)} searchPlaceholder="Cari nomor Fill Up / vendor…" emptyTitle="Belum ada Fill Up" />;
}
