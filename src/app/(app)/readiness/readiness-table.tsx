"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/primitives";
import { fmtQty } from "@/lib/utils";

interface Row { vendor: string; pat: string; description: string; category: string; keterangan: string; readiness: string; min: number; sto: number; satuan: string; lastIn: string; lastOut: string; deficit: number }

const cols: ColumnDef<Row, unknown>[] = [
  { accessorKey: "vendor", header: "Vendor" },
  { accessorKey: "pat", header: "Material", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
  { accessorKey: "description", header: "Deskripsi" },
  { accessorKey: "category", header: "Kategori" },
  { accessorKey: "keterangan", header: "Keterangan" },
  { accessorKey: "readiness", header: "Readiness", cell: (c) => <Badge tone={c.getValue() === "AV" ? "success" : "danger"}>{c.getValue() as string}</Badge> },
  { accessorKey: "min", header: "Min", cell: (c) => <span className="num">{fmtQty(c.getValue() as number)}</span> },
  { accessorKey: "sto", header: "STO", cell: (c) => <span className="num">{fmtQty(c.getValue() as number)}</span> },
  { accessorKey: "satuan", header: "Satuan" },
  { accessorKey: "lastIn", header: "Last IN" },
  { accessorKey: "lastOut", header: "Last OUT" },
];

export function ReadinessTable({ rows }: { rows: Row[] }) {
  return <DataTable columns={cols} data={rows} searchPlaceholder="Cari material / vendor…" pageSize={50} />;
}
