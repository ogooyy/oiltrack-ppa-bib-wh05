"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Pencil, Printer, Trash2, FileText } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button, Field, Input, NativeSelect, Textarea, ErrorState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";
import { fmtDate, todayWita } from "@/lib/utils";
import { saveIbcAction } from "@/app/(app)/ogdc-actions";
import { uploadPhoto } from "@/components/ogdc/trx-form";

export const IBC_STATUS = ["KELUAR", "DALAM PERJALANAN", "DITERIMA VENDOR", "SELESAI", "DIBATALKAN"] as const;
interface Item { modelUnit: string; code: string; itemName: string; qty: number | string; unit: string; note: string }
export interface IbcRow {
  id: string; ibc_no: string; trx_date: string; transaction_type: string; vendor_name: string | null; no_sj: string | null; sloc_asal: string | null; tujuan: string | null;
  qty_ibc: number; items: Item[]; condition: string | null; status: string; pic: string | null; driver: string | null; vehicle_no: string | null; received_by: string | null;
  received_date: string | null; notes: string | null; created_by_name: string | null;
}
const blankItem = (): Item => ({ modelUnit: "TRUCK LONGBED", code: "", itemName: "IBC KOSONG BEKAS", qty: 1, unit: "PC", note: "SUPPLY IBC KOSONG BEKAS" });
const tone = (s: string) => (s === "SELESAI" || s === "DITERIMA VENDOR" ? "success" : s === "DIBATALKAN" ? "neutral" : s === "DALAM PERJALANAN" ? "info" : "warning") as "success" | "neutral" | "info" | "warning";

export function IbcView({ rows, vendors, slocs, types, monitoringHref }: { rows: IbcRow[]; vendors: string[]; slocs: string[]; types: string[]; monitoringHref: string }) {
  const router = useRouter();
  const [f, setF] = React.useState<(Omit<IbcRow, "qty_ibc" | "ibc_no" | "created_by_name"> & { id: string }) | null>(null);
  const [photo, setPhoto] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState<string | null>(null);
  const openNew = () => { setErr(null); setPhoto(null); setF({ id: "", trx_date: todayWita(), transaction_type: "PENGEMBALIAN KE VENDOR", vendor_name: "", no_sj: "", sloc_asal: "WH05", tujuan: "",
    items: [blankItem()], condition: "BAIK", status: "KELUAR", pic: "", driver: "", vehicle_no: "", received_by: "", received_date: "", notes: "" }); };
  const set = <K extends keyof NonNullable<typeof f>>(k: K, v: NonNullable<typeof f>[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const setItem = (i: number, p: Partial<Item>) => setF((x) => (x ? { ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...p } : it)) } : x));
  const save = async () => {
    if (!f) return;
    setBusy(true); setErr(null);
    try {
      const photoPath = photo ? await uploadPhoto(photo, "ibc") : undefined;
      const r = await saveIbcAction({ id: f.id || undefined, date: f.trx_date, transactionType: f.transaction_type, vendor: f.vendor_name, noSj: f.no_sj, slocAsal: f.sloc_asal,
        tujuan: f.tujuan, items: f.items, condition: f.condition, status: f.status, pic: f.pic, driver: f.driver, vehicleNo: f.vehicle_no, receivedBy: f.received_by,
        receivedDate: f.received_date, notes: f.notes, photoPath });
      if (!r.ok) return setErr(r.error);
      toast.success(f.id ? "Data IBC berhasil diperbarui." : `Data INPUT IBC berhasil disimpan: ${r.data.ibc_no}`); setF(null); router.refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const cols: ColumnDef<IbcRow, unknown>[] = [
    { accessorKey: "trx_date", header: "Tanggal", cell: (c) => fmtDate(c.getValue() as string) },
    { accessorKey: "ibc_no", header: "ID", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
    { accessorKey: "transaction_type", header: "Pergerakan" },
    { accessorKey: "vendor_name", header: "Vendor" },
    { id: "rute", header: "Asal → Tujuan", accessorFn: (r) => `${r.sloc_asal ?? "-"} → ${r.tujuan ?? "-"}` },
    { accessorKey: "qty_ibc", header: "Qty", cell: (c) => <span className="num">{Number(c.getValue())}</span> },
    { id: "codes", header: "No IBC / GT", accessorFn: (r) => r.items.map((i) => i.code).join(", "), cell: (c) => <span className="text-xs">{c.getValue() as string}</span> },
    { accessorKey: "status", header: "Status", cell: (c) => <Badge tone={tone(c.getValue() as string)}>{c.getValue() as string}</Badge> },
    { accessorKey: "no_sj", header: "No SJ / DN" },
    { accessorKey: "pic", header: "PIC" },
    { id: "act", header: "", cell: (c) => { const r = c.row.original; return (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Button asChild size="sm" variant="ghost" aria-label="Cetak Delivery Note"><a href={`/print/dn/${r.id}`} target="_blank" rel="noreferrer"><Printer /></a></Button>
        <Button size="sm" variant="ghost" aria-label="Edit" onClick={() => { setErr(null); setPhoto(null); setF({ ...r, received_date: r.received_date ?? "", items: r.items.length ? r.items : [blankItem()] }); }}><Pencil /></Button>
      </div>); } },
  ];
  return (<>
    <DataTable columns={cols} data={rows} searchPlaceholder="Cari No IBC, SJ, vendor, driver…" pageSize={50}
      toolbar={<div className="flex gap-2"><Button asChild size="sm" variant="outline"><a href={monitoringHref} target="_blank" rel="noreferrer"><FileText /> PDF Monitoring</a></Button><Button size="sm" onClick={openNew}><Plus /> Input IBC</Button></div>} />
    <Modal open={!!f} onOpenChange={(o) => !o && setF(null)} title={f?.id ? "Edit data IBC" : "Input IBC / GT"} size="lg"
      footer={<><Button variant="outline" onClick={() => setF(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
      {f && <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Tanggal keluar" required><Input type="date" value={f.trx_date} onChange={(e) => set("trx_date", e.target.value)} /></Field>
          <Field label="Jenis pergerakan" required><Input list="ibc-types" value={f.transaction_type} onChange={(e) => set("transaction_type", e.target.value.toUpperCase())} /><datalist id="ibc-types">{types.map((t) => <option key={t} value={t} />)}</datalist></Field>
          <Field label="Status"><NativeSelect value={f.status} onChange={(e) => set("status", e.target.value)}>{IBC_STATUS.map((s) => <option key={s}>{s}</option>)}</NativeSelect></Field>
          <Field label="Vendor"><NativeSelect value={f.vendor_name ?? ""} onChange={(e) => set("vendor_name", e.target.value)}><option value="">-</option>{vendors.map((v) => <option key={v}>{v}</option>)}</NativeSelect></Field>
          <Field label="SLOC asal" required><Input list="ibc-slocs" value={f.sloc_asal ?? ""} onChange={(e) => set("sloc_asal", e.target.value.toUpperCase())} /></Field>
          <Field label="Tujuan / Kepada"><Input list="ibc-slocs" value={f.tujuan ?? ""} onChange={(e) => set("tujuan", e.target.value.toUpperCase())} /></Field>
          <datalist id="ibc-slocs">{[...slocs, ...vendors].map((s) => <option key={s} value={s} />)}</datalist>
          <Field label="No SJ / No DN"><Input value={f.no_sj ?? ""} onChange={(e) => set("no_sj", e.target.value)} /></Field>
          <Field label="Dibuat oleh / PIC" required><Input value={f.pic ?? ""} onChange={(e) => set("pic", e.target.value.toUpperCase())} /></Field>
          <Field label="Kondisi"><NativeSelect value={f.condition ?? "BAIK"} onChange={(e) => set("condition", e.target.value)}><option>BAIK</option><option>RUSAK</option><option>BOCOR</option></NativeSelect></Field>
          <Field label="Expedisi / Driver"><Input value={f.driver ?? ""} onChange={(e) => set("driver", e.target.value.toUpperCase())} /></Field>
          <Field label="Nama, Plat No & HP"><Input value={f.vehicle_no ?? ""} onChange={(e) => set("vehicle_no", e.target.value.toUpperCase())} placeholder="NAMA / DA 1234 XX / 08xx" /></Field>
          <Field label="Diterima oleh"><Input value={f.received_by ?? ""} onChange={(e) => set("received_by", e.target.value.toUpperCase())} /></Field>
          <Field label="Tanggal diterima"><Input type="date" value={f.received_date ?? ""} onChange={(e) => set("received_date", e.target.value)} /></Field>
          <Field label="Foto bukti" className="md:col-span-2"><Input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></Field>
          <Field label="Catatan" className="md:col-span-3"><Textarea rows={2} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} placeholder={"KONDISI DOOR TO DOOR SERVICE\nPENGANGKUT MENERIMA BARANG KIRIMAN"} /></Field>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Detail IBC / GT · total {f.items.reduce((a, i) => a + Number(i.qty || 0), 0)}</h3>
            <Button size="sm" variant="outline" onClick={() => set("items", [...f.items, blankItem()])}><Plus /> Tambah</Button></div>
          <div className="space-y-2">{f.items.map((it, i) => (
            <div key={i} className="grid gap-2 rounded border border-border p-2 md:grid-cols-[1.2fr_1fr_1.4fr_0.6fr_0.6fr_1.4fr_auto]">
              <Input aria-label="Model unit" value={it.modelUnit} onChange={(e) => setItem(i, { modelUnit: e.target.value.toUpperCase() })} placeholder="Model unit" />
              <Input aria-label="Kode / No IBC" value={it.code} onChange={(e) => setItem(i, { code: e.target.value.toUpperCase() })} placeholder="No IBC / GT" />
              <Input aria-label="Nama barang" value={it.itemName} onChange={(e) => setItem(i, { itemName: e.target.value.toUpperCase() })} placeholder="Nama barang" />
              <Input aria-label="Qty" type="number" min="0" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} />
              <Input aria-label="Satuan" value={it.unit} onChange={(e) => setItem(i, { unit: e.target.value.toUpperCase() })} />
              <Input aria-label="Catatan" value={it.note} onChange={(e) => setItem(i, { note: e.target.value.toUpperCase() })} placeholder="Catatan" />
              <Button size="sm" variant="ghost" aria-label="Hapus" disabled={f.items.length === 1} onClick={() => set("items", f.items.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>))}</div>
        </div>
        {err && <ErrorState message={err} />}
      </div>}
    </Modal>
  </>);
}
