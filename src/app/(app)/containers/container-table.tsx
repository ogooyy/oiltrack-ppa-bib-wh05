"use client";

import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { StatusBadge, Badge } from "@/components/ui/primitives";
import { fmtDate, fmtDateTime, todayWita, APP_TZ } from "@/lib/utils";

interface Row { id: string; container_type: string; serial_no: string; status: string; content_status: string; physical_condition: string; current_custody: string | null; last_received_at: string | null; expected_return_date: string | null; vendors: { code: string } | null; locations: { name: string } | null; delivery_notes: { dn_no: string } | null }

const days = (v: string | null) => (v ? Math.floor((Date.parse(todayWita()) - Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: APP_TZ }).format(new Date(v)))) / 86400000) : null);
const outstanding = (s: string) => !["AT_VENDOR", "RETURNED"].includes(s);

const columns: ColumnDef<Row, unknown>[] = [
  { accessorKey: "serial_no", header: "Nomor", cell: (c) => <span className="font-mono text-xs font-semibold">{c.getValue() as string}</span> },
  { accessorKey: "container_type", header: "Type", cell: (c) => (c.getValue() === "IBC" ? "IBC" : "Grease Tank") },
  { id: "vendor", header: "Vendor", accessorFn: (r) => r.vendors?.code },
  { accessorKey: "last_received_at", header: "Last Receiving", cell: (c) => <span className="text-xs">{fmtDateTime(c.getValue() as string)}</span> },
  { id: "loc", header: "Lokasi", accessorFn: (r) => r.locations?.name },
  { accessorKey: "content_status", header: "Isi" },
  { id: "outst", header: "Outstanding", accessorFn: (r) => (outstanding(r.status) ? "Ya" : "Tidak"), cell: (c) => (c.getValue() === "Ya" ? <Badge tone="warning">Belum kembali</Badge> : <span className="text-xs text-muted">—</span>) },
  { id: "days", header: "Hari", meta: { align: "right" }, accessorFn: (r) => (outstanding(r.status) ? days(r.last_received_at) : null), cell: (c) => (c.getValue() === null ? "—" : String(c.getValue())) },
  { accessorKey: "expected_return_date", header: "Expected Return", cell: (c) => { const v = c.getValue() as string | null; const late = v && v < todayWita() && outstanding(c.row.original.status); return <span className={late ? "font-semibold text-danger" : ""}>{fmtDate(v)}</span>; } },
  { accessorKey: "physical_condition", header: "Kondisi", cell: (c) => <StatusBadge status={c.getValue() as string === "GOOD" ? "NORMAL" : (c.getValue() as string)} /> },
  { id: "dn", header: "Last DN", accessorFn: (r) => r.delivery_notes?.dn_no, cell: (c) => <span className="font-mono text-xs">{(c.getValue() as string) ?? "—"}</span> },
  { accessorKey: "status", header: "Status", cell: (c) => <StatusBadge status={c.getValue() as string} /> },
];

export function ContainerTable({ rows }: { rows: Row[] }) {
  const router = useRouter();
  return <DataTable columns={columns} data={rows} onRowClick={(r) => router.push(`/containers/${r.id}`)} searchPlaceholder="Cari nomor IBC / GT, vendor…" emptyTitle="Belum ada container" emptyDescription="Daftarkan di Master Data › Container Master." />;
}
