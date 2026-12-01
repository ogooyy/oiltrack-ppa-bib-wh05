"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button, Card, CardHeader, Field, Input, NativeSelect, ErrorState } from "@/components/ui/primitives";
import { Modal, ConfirmDialog, Combobox } from "@/components/ui/overlays";
import { ImportButton } from "@/components/ogdc/import-button";
import { fmtQty, fmtDate, todayWita } from "@/lib/utils";
import { savePlanAction, deletePlanAction } from "@/app/(app)/ogdc-actions";
import type { PlanRow } from "@/lib/server/ogdc";

interface Fill { fillup_no: string; vendor: string; qty_order: number; incoming: number; selisih: number; progress: number; result: string; items: number; receipts: { trx_no: string; trx_date: string; qty: number; do_number: string | null }[] }
const tone = (r: string) => (r === "Sesuai" ? "success" : r === "Lebih" ? "info" : "warning") as "success" | "info" | "warning";
const empty = { id: "", fillupNo: "", planDate: todayWita(), patNumber: "", description: "", qtyOrder: "", satuan: "", vendor: "", status: "Open" };

export function PlansView({ data, canEdit, materials, vendors }: { data: { rows: PlanRow[]; fillups: Fill[] }; canEdit: boolean; materials: { pat: string; description: string; vendor: string; satuan: string }[]; vendors: string[] }) {
  const router = useRouter();
  const [form, setForm] = React.useState<typeof empty | null>(null);
  const [del, setDel] = React.useState<PlanRow | null>(null);
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null);
    const r = await savePlanAction({ ...form!, id: form!.id || undefined });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success("Rencana Fill Up berhasil disimpan."); setForm(null); router.refresh();
  };
  const seenPat = new Set<string>();
  const patOpts = materials.filter((m) => !seenPat.has(m.pat) && seenPat.add(m.pat)).map((m) => ({ value: m.pat, label: m.pat, sublabel: `${m.description} · ${m.vendor}` }));
  const cols: ColumnDef<PlanRow, unknown>[] = [
    { accessorKey: "fillup_no", header: "No Fill Up", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
    { accessorKey: "plan_date", header: "Tgl rencana", cell: (c) => fmtDate(c.getValue() as string) },
    { accessorKey: "vendor_name", header: "Vendor" },
    { accessorKey: "pat_number", header: "Part number", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
    { accessorKey: "description", header: "Deskripsi" },
    { accessorKey: "qty_order", header: "Order", cell: (c) => <span className="num">{fmtQty(c.getValue() as number)}</span> },
    { accessorKey: "incoming", header: "Masuk", cell: (c) => <span className="num">{fmtQty(c.getValue() as number)}</span> },
    { accessorKey: "selisih", header: "Selisih", cell: (c) => <span className="num">{fmtQty(c.getValue() as number)}</span> },
    { accessorKey: "progress", header: "%", cell: (c) => <span className="num">{(c.getValue() as number).toFixed(0)}%</span> },
    { accessorKey: "satuan", header: "Satuan" },
    { accessorKey: "result", header: "Status", cell: (c) => <Badge tone={tone(c.getValue() as string)}>{c.getValue() as string}</Badge> },
    ...(canEdit ? [{ id: "act", header: "", cell: (c) => { const r = c.row.original as PlanRow; return (
      <div className="flex justify-end gap-1">
        <Button size="sm" variant="ghost" aria-label="Edit" onClick={() => setForm({ id: r.id, fillupNo: r.fillup_no, planDate: r.plan_date, patNumber: r.pat_number, description: r.description ?? "", qtyOrder: String(r.qty_order), satuan: r.satuan ?? "", vendor: r.vendor_name ?? "", status: r.status })}><Pencil /></Button>
        <Button size="sm" variant="ghost" className="text-danger" aria-label="Hapus" onClick={() => setDel(r)}><Trash2 /></Button>
      </div>); } } as ColumnDef<PlanRow, unknown>] : []),
  ];
  return (<>
    <Card className="mb-4">
      <CardHeader title="Ringkasan per Fill Up" description="Klik baris untuk melihat penerimaan (Data IN) yang memakai Fill Up tersebut." />
      <div className="divide-y divide-border">
        {data.fillups.map((f) => { const k = f.vendor + f.fillup_no; return (
          <div key={k}>
            <button className="grid w-full grid-cols-2 gap-2 px-4 py-3 text-left text-sm hover:bg-surface-2 md:grid-cols-[2fr_1fr_1fr_1fr_1fr_2fr_auto]" onClick={() => setOpen(open === k ? null : k)}>
              <span className="font-mono text-xs font-semibold">{f.fillup_no}</span><span>{f.vendor}</span><span className="num">Order {fmtQty(f.qty_order)}</span>
              <span className="num">Masuk {fmtQty(f.incoming)}</span><span className="num">Selisih {fmtQty(f.selisih)}</span>
              <span className="flex items-center gap-2"><span className="h-2 flex-1 rounded bg-surface-2"><span className="block h-2 rounded bg-accent" style={{ width: `${Math.min(100, f.progress)}%` }} /></span><span className="num text-xs">{f.progress.toFixed(0)}%</span></span>
              <Badge tone={tone(f.result)}>{f.result}</Badge>
            </button>
            {open === k && <div className="bg-surface-2 px-4 py-3 text-xs">{f.receipts.length ? f.receipts.map((r) => (
              <div key={r.trx_no} className="flex gap-4 py-0.5"><span className="font-mono">{r.trx_no}</span><span>{fmtDate(r.trx_date)}</span><span>DO {r.do_number ?? "-"}</span><span className="num">{fmtQty(r.qty)}</span></div>
            )) : "Belum ada penerimaan memakai Fill Up ini."}</div>}
          </div>); })}
        {!data.fillups.length && <p className="p-6 text-center text-sm text-muted">Belum ada rencana Fill Up.</p>}
      </div>
    </Card>
    <DataTable columns={cols} data={data.rows} searchPlaceholder="Cari Fill Up, part number, vendor…" pageSize={50}
      toolbar={canEdit ? <div className="flex gap-2"><ImportButton kind="plan" /><Button size="sm" onClick={() => setForm({ ...empty })}><Plus /> Tambah rencana</Button></div> : undefined} />
    <Modal open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form?.id ? "Edit rencana Fill Up" : "Tambah rencana Fill Up"}
      footer={<><Button variant="outline" onClick={() => setForm(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
      {form && <div className="grid gap-3 md:grid-cols-2">
        <Field label="No Fill Up" required><Input value={form.fillupNo} onChange={(e) => setForm({ ...form, fillupNo: e.target.value.toUpperCase() })} placeholder="FILLUP/DESEMBER/I/2026" /></Field>
        <Field label="Tanggal rencana"><Input type="date" value={form.planDate} onChange={(e) => setForm({ ...form, planDate: e.target.value })} /></Field>
        <Field label="Part number" required className="md:col-span-2"><Combobox options={patOpts} value={form.patNumber} onChange={(v) => { const m = materials.find((x) => x.pat === v); setForm({ ...form, patNumber: v, description: m?.description ?? "", vendor: m?.vendor ?? form.vendor, satuan: m?.satuan ?? form.satuan }); }} /></Field>
        <Field label="Qty order" required><Input type="number" min="0" step="any" value={form.qtyOrder} onChange={(e) => setForm({ ...form, qtyOrder: e.target.value })} /></Field>
        <Field label="Satuan"><Input value={form.satuan} onChange={(e) => setForm({ ...form, satuan: e.target.value.toUpperCase() })} /></Field>
        <Field label="Vendor"><NativeSelect value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })}><option value="">-</option>{vendors.map((v) => <option key={v}>{v}</option>)}</NativeSelect></Field>
        <Field label="Status"><NativeSelect value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Open</option><option>Closed</option></NativeSelect></Field>
        {err && <div className="md:col-span-2"><ErrorState message={err} /></div>}
      </div>}
    </Modal>
    <ConfirmDialog open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Hapus rencana ${del?.fillup_no ?? ""} · ${del?.pat_number ?? ""}?`} tone="danger" confirmLabel="Hapus"
      onConfirm={async () => { const r = await deletePlanAction(del!.id); if (!r.ok) { toast.error(r.error); throw new Error(); } toast.success("Rencana berhasil dihapus."); router.refresh(); }} />
  </>);
}
