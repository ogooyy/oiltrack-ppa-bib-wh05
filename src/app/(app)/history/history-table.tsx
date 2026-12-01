"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Printer, Pencil, Trash2, Image as ImageIcon } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/overlays";
import { SimpleTable } from "@/components/ogdc/kpi";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fmtQty, fmtDateTime, fmtDate } from "@/lib/utils";
import { voidTrxAction } from "@/app/(app)/ogdc-actions";

export interface HRow {
  id: string; trx_no: string; trx_type: "IN" | "OUT"; trx_date: string; shift: string | null; vendor: string | null; penerima: string | null; sumber: string | null;
  tujuan: string | null; do_number: string | null; fillup_no: string | null; status: string; void_reason: string | null; created_by_name: string | null; created_at: string;
  photo_path: string | null; doc_kind: string;
  details: { id: string; pat: string; description: string; qty: number; satuan: string | null; no_lambung: string | null; before: number | null; after: number | null }[];
}

export function HistoryTable({ rows, canEdit }: { rows: HRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [sel, setSel] = React.useState<HRow | null>(null);
  const [del, setDel] = React.useState<HRow | null>(null);
  const openPhoto = async (p: string) => {
    const { data, error } = await supabaseBrowser().storage.from("oiltrack-private").createSignedUrl(p, 120);
    if (error || !data) return toast.error("Foto tidak bisa dibuka");
    window.open(data.signedUrl, "_blank", "noopener");
  };
  const cols: ColumnDef<HRow, unknown>[] = [
    { accessorKey: "trx_date", header: "Tanggal", cell: (c) => fmtDate(c.getValue() as string) },
    { accessorKey: "trx_type", header: "Tipe", cell: (c) => <Badge tone={c.getValue() === "IN" ? "success" : "warning"}>{c.row.original.doc_kind === "TRANSFER_LT" ? "OUT · LT" : (c.getValue() as string)}</Badge> },
    { accessorKey: "trx_no", header: "ID", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
    { accessorKey: "shift", header: "Shift" },
    { accessorKey: "vendor", header: "Vendor" },
    { id: "rute", header: "Sumber → Tujuan", accessorFn: (r) => `${r.sumber ?? "-"} → ${r.tujuan ?? "-"}` },
    { id: "material", header: "Material", accessorFn: (r) => r.details.map((d) => `${d.pat} ${d.description} ${d.no_lambung ?? ""}`).join(" "),
      cell: (c) => <span className="text-xs">{c.row.original.details.length} item · {c.row.original.details[0]?.description}</span> },
    { id: "qty", header: "Qty", accessorFn: (r) => r.details.reduce((a, d) => a + d.qty, 0), cell: (c) => <span className="num">{fmtQty(c.getValue() as number)}</span> },
    { id: "ref", header: "DO / Fill Up", accessorFn: (r) => `${r.do_number ?? ""} ${r.fillup_no ?? ""}`, cell: (c) => <span className="text-xs">{c.row.original.do_number ?? "-"}{c.row.original.fillup_no ? ` · ${c.row.original.fillup_no}` : ""}</span> },
    { accessorKey: "created_by_name", header: "User" },
    { id: "act", header: "", cell: (c) => {
      const r = c.row.original;
      return (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button asChild size="sm" variant="ghost" aria-label="Cetak PDF"><a href={`/print/${r.trx_type === "IN" ? "ba" : r.doc_kind === "TRANSFER_LT" ? "tf" : "mr"}/${r.id}`} target="_blank" rel="noreferrer"><Printer /></a></Button>
          {canEdit && r.status === "POSTED" && <>
            <Button asChild size="sm" variant="ghost" aria-label="Edit"><Link href={`/history/${r.id}/edit`}><Pencil /></Link></Button>
            <Button size="sm" variant="ghost" className="text-danger" aria-label="Hapus" onClick={() => setDel(r)}><Trash2 /></Button>
          </>}
        </div>
      );
    } },
  ];
  return (<>
    <DataTable columns={cols} data={rows} onRowClick={setSel} searchPlaceholder="Cari DO, Fill Up, material, No Lambung, tujuan…" pageSize={50}
      rowClassName={(r) => (r.status === "VOID" ? "opacity-60 line-through" : undefined)} />
    <Modal open={!!sel} onOpenChange={(o) => !o && setSel(null)} title={sel ? `${sel.trx_type} · ${sel.trx_no}` : ""} size="lg"
      description={sel ? `${fmtDate(sel.trx_date)} · ${sel.shift ?? "-"} · dibuat ${fmtDateTime(sel.created_at)} oleh ${sel.created_by_name ?? "-"}` : undefined}>
      {sel && <div className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {[["Vendor", sel.vendor], ["Penerima", sel.penerima], ["Sumber", sel.sumber], ["Tujuan", sel.tujuan], ["DO / No MR", sel.do_number], ["Fill Up", sel.fillup_no]].map(([k, v]) => (
            <div key={k}><div className="text-xs text-muted">{k}</div><div className="font-medium">{v || "-"}</div></div>))}
        </div>
        {sel.status === "VOID" && <p className="text-danger">Dihapus: {sel.void_reason}</p>}
        <SimpleTable head={["Material", "Deskripsi", "Qty", "Satuan", "No Lambung", "Stok sebelum", "Stok sesudah"]} align={["l", "l", "r", "l", "l", "r", "r"]}
          rows={sel.details.map((d) => [<span key="p" className="font-mono text-xs">{d.pat}</span>, d.description, fmtQty(d.qty), d.satuan, d.no_lambung ?? "-", d.before == null ? "-" : fmtQty(d.before), d.after == null ? "-" : fmtQty(d.after)])} />
        {sel.photo_path && <Button variant="outline" size="sm" onClick={() => openPhoto(sel.photo_path!)}><ImageIcon /> Lihat foto bukti</Button>}
      </div>}
    </Modal>
    <ConfirmDialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Hapus transaksi ${del?.trx_no ?? ""}?`} tone="danger" requireReason confirmLabel="Hapus"
      description="Stok dikembalikan seperti sebelum transaksi ini. Data asli tetap tersimpan dengan status VOID."
      onConfirm={async (reason) => {
        const r = await voidTrxAction(del!.id, reason ?? "");
        if (!r.ok) { toast.error(r.error); throw new Error(r.error); }
        toast.success(`Transaksi ${del!.trx_no} berhasil dihapus.`); setDel(null); router.refresh();
      }} />
  </>);
}
