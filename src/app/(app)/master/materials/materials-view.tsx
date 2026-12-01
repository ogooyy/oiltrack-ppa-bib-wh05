"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Pencil, Ban } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button, Field, Input, NativeSelect, ErrorState } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/overlays";
import { ImportButton } from "@/components/ogdc/import-button";
import { fmtQty } from "@/lib/utils";
import { saveMaterialAction } from "@/app/(app)/ogdc-actions";
import type { MatRow } from "@/lib/server/ogdc";

type F = { id: string; patNumber: string; description: string; oilType: string; vendor: string; packageQty: string; uom: string; satuan: string; minStock: string; currentStock: string; status: string };
const toForm = (m?: MatRow): F => ({ id: m?.id ?? "", patNumber: m?.pat ?? "", description: m?.description ?? "", oilType: m?.oil_type ?? "CONSIGNMENT", vendor: m?.vendor ?? "",
  packageQty: m?.package_qty == null ? "" : String(m.package_qty), uom: m?.uom ?? "", satuan: m?.satuan || "LITER", minStock: String(m?.min ?? 0), currentStock: String(m?.cur ?? 0), status: m?.status ?? "Active" });

export function MaterialsView({ rows, vendors, canEdit }: { rows: MatRow[]; vendors: string[]; canEdit: boolean }) {
  const router = useRouter();
  const [f, setF] = React.useState<F | null>(null);
  const [orig, setOrig] = React.useState<string>("");
  const [off, setOff] = React.useState<MatRow | null>(null);
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState<string | null>(null);
  const save = async () => {
    if (!f) return;
    setBusy(true); setErr(null);
    const r = await saveMaterialAction({ ...f, id: f.id || undefined, currentStock: f.currentStock !== orig ? f.currentStock : undefined });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success("Material berhasil disimpan."); setF(null); router.refresh();
  };
  const cols: ColumnDef<MatRow, unknown>[] = [
    { accessorKey: "legacy_id", header: "ID", cell: (c) => <span className="font-mono text-xs">{(c.getValue() as string) ?? "-"}</span> },
    { accessorKey: "pat", header: "PAT number", cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
    { accessorKey: "description", header: "Deskripsi" },
    { accessorKey: "oil_type", header: "Oil type" },
    { accessorKey: "vendor", header: "Vendor" },
    { accessorKey: "package_qty", header: "Isi kemasan", cell: (c) => <span className="num">{c.getValue() == null ? "-" : fmtQty(c.getValue() as number)}</span> },
    { accessorKey: "uom", header: "UOM" },
    { accessorKey: "satuan", header: "Satuan" },
    { accessorKey: "min", header: "Min stock", cell: (c) => <span className="num">{fmtQty(c.getValue() as number)}</span> },
    { accessorKey: "cur", header: "Current stock", cell: (c) => { const m = c.row.original; return <span className={`num font-semibold ${m.cur < m.min ? "text-danger" : ""}`}>{fmtQty(m.cur)}</span>; } },
    { accessorKey: "status", header: "Status", cell: (c) => <Badge tone={c.getValue() === "Active" ? "success" : c.getValue() === "Inactive" ? "neutral" : "warning"}>{c.getValue() as string}</Badge> },
    ...(canEdit ? [{ id: "act", header: "", cell: (c) => { const m = c.row.original as MatRow; return (
      <div className="flex justify-end gap-1">
        <Button size="sm" variant="ghost" aria-label="Edit" onClick={() => { const x = toForm(m); setOrig(x.currentStock); setErr(null); setF(x); }}><Pencil /></Button>
        {m.status !== "Inactive" && <Button size="sm" variant="ghost" aria-label="Nonaktifkan" onClick={() => setOff(m)}><Ban /></Button>}
      </div>); } } as ColumnDef<MatRow, unknown>] : []),
  ];
  return (<>
    <DataTable columns={cols} data={rows} searchPlaceholder="Cari PAT number, deskripsi, vendor…" pageSize={100}
      rowClassName={(m) => (m.status === "Inactive" ? "opacity-50" : undefined)}
      toolbar={canEdit ? <div className="flex gap-2"><ImportButton kind="material" /><Button size="sm" onClick={() => { const x = toForm(); setOrig(x.currentStock); setErr(null); setF(x); }}><Plus /> Tambah material</Button></div> : undefined} />
    <Modal open={!!f} onOpenChange={(o) => !o && setF(null)} title={f?.id ? "Edit material" : "Tambah material"} size="lg"
      footer={<><Button variant="outline" onClick={() => setF(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
      {f && <div className="grid gap-3 md:grid-cols-3">
        <Field label="PAT number" required><Input value={f.patNumber} onChange={(e) => setF({ ...f, patNumber: e.target.value })} /></Field>
        <Field label="Deskripsi" required className="md:col-span-2"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Oil type"><NativeSelect value={f.oilType} onChange={(e) => setF({ ...f, oilType: e.target.value })}><option>CONSIGNMENT</option><option>NON CONSIGNMENT</option></NativeSelect></Field>
        <Field label="Vendor"><NativeSelect value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })}><option value="">-</option>{vendors.map((v) => <option key={v}>{v}</option>)}</NativeSelect></Field>
        <Field label="Status"><NativeSelect value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option>Active</option><option>Incomplete</option><option>Inactive</option></NativeSelect></Field>
        <Field label="Isi kemasan (package qty)"><Input type="number" min="0" step="any" value={f.packageQty} onChange={(e) => setF({ ...f, packageQty: e.target.value })} /></Field>
        <Field label="UOM kemasan"><NativeSelect value={f.uom} onChange={(e) => setF({ ...f, uom: e.target.value })}><option value="">-</option>{["IBC", "DRUM", "PAIL", "BIN", "CAN"].map((u) => <option key={u}>{u}</option>)}</NativeSelect></Field>
        <Field label="Satuan stok"><NativeSelect value={f.satuan} onChange={(e) => setF({ ...f, satuan: e.target.value })}>{["LITER", "KG", "PAIL", "DRUM", "IBC", "CAN"].map((u) => <option key={u}>{u}</option>)}</NativeSelect></Field>
        <Field label="Min stock"><Input type="number" min="0" step="any" value={f.minStock} onChange={(e) => setF({ ...f, minStock: e.target.value })} /></Field>
        <Field label="Current stock" hint={f.currentStock !== orig ? "Perubahan dicatat sebagai adjustment" : undefined}><Input type="number" min="0" step="any" value={f.currentStock} onChange={(e) => setF({ ...f, currentStock: e.target.value })} /></Field>
        {err && <div className="md:col-span-3"><ErrorState message={err} /></div>}
      </div>}
    </Modal>
    <ConfirmDialog open={!!off} onOpenChange={(o) => !o && setOff(null)} title={`Nonaktifkan ${off?.pat ?? ""}?`} confirmLabel="Nonaktifkan" tone="danger"
      description="Material tidak muncul lagi di form transaksi. Stok & riwayat tetap tersimpan."
      onConfirm={async () => { const x = toForm(off!); const r = await saveMaterialAction({ ...x, status: "Inactive", currentStock: undefined }); if (!r.ok) { toast.error(r.error); throw new Error(); } toast.success("Material dinonaktifkan."); router.refresh(); }} />
  </>);
}
