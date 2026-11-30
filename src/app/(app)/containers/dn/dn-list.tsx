"use client";

import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/utils";

interface Row { id: string; dn_no: string; dn_date: string; movement_type: string; status: string; ref_no: string | null; driver_name: string | null; vendors: { code: string } | null; dest: { name: string } | null; delivery_note_items: { id: string }[] }

const columns: ColumnDef<Row, unknown>[] = [
  { accessorKey: "dn_no", header: "DN No", cell: (c) => <span className="font-mono text-xs font-semibold">{c.getValue() as string}</span> },
  { accessorKey: "dn_date", header: "Tanggal", cell: (c) => <span className="text-xs">{fmtDateTime(c.getValue() as string)}</span> },
  { accessorKey: "movement_type", header: "Movement" },
  { id: "vendor", header: "Vendor", accessorFn: (r) => r.vendors?.code },
  { id: "dest", header: "Tujuan", accessorFn: (r) => r.dest?.name },
  { id: "n", header: "Container", meta: { align: "right" }, accessorFn: (r) => r.delivery_note_items.length },
  { accessorKey: "ref_no", header: "Ref", cell: (c) => <span className="font-mono text-xs">{(c.getValue() as string) ?? "—"}</span> },
  { accessorKey: "status", header: "Status", cell: (c) => <StatusBadge status={c.getValue() as string} /> },
];

export function DnList({ rows }: { rows: Row[] }) {
  const router = useRouter();
  return <DataTable columns={columns} data={rows} onRowClick={(r) => router.push(`/containers/dn/${r.id}`)} searchPlaceholder="Cari DN, vendor, ref…" emptyTitle="Belum ada Delivery Note" />;
}
