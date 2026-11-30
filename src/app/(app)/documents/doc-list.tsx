"use client";

import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/utils";

interface Row { id: string; no: string; date: string; status: string; a?: string | null; b?: string | null; c?: string | null; d?: string | null }

export function DocList({ rows, base, labels }: { rows: Row[]; base: string; labels: [string, string, string, string, string] }) {
  const router = useRouter();
  const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: "no", header: labels[0], cell: (c) => <span className="font-mono text-xs font-semibold">{c.getValue() as string}</span> },
    { accessorKey: "date", header: "Tanggal", cell: (c) => fmtDate(c.getValue() as string) },
    { accessorKey: "a", header: labels[1], cell: (c) => <span className="font-mono text-xs">{(c.getValue() as string) ?? ""}</span> },
    { accessorKey: "b", header: labels[2] }, { accessorKey: "c", header: labels[3] }, { accessorKey: "d", header: labels[4] },
    { accessorKey: "status", header: "Status", cell: (c) => <StatusBadge status={c.getValue() as string} /> },
  ];
  return <DataTable columns={columns} data={rows} onRowClick={(r) => router.push(`${base}/${r.id}`)} searchPlaceholder="Cari nomor dokumen / issuing…" emptyTitle="Belum ada dokumen" />;
}
