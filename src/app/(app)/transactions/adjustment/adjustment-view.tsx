"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Check, X } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Button, Card, Field, Input, NativeSelect, StatusBadge, ErrorState, Badge } from "@/components/ui/primitives";
import { Modal, Combobox, ConfirmDialog } from "@/components/ui/overlays";
import { useIdempotencyKey } from "@/lib/client-hooks";
import { requestAdjustmentAction, approveAdjustmentAction } from "../actions";
import { fmtDateTime, fmtQty } from "@/lib/utils";

interface Row { id: string; adjustment_no: string; adjusted_at: string; direction: string; qty: number; reason: string; source: string; status: string; materials: { material_code: string; description: string; base_uom: string }; locations: { code: string } }

export function AdjustmentView({ rows, materials, locations, canApprove }: { rows: Row[]; materials: { id: string; material_code: string; description: string; base_uom: string }[]; locations: { id: string; code: string; name: string }[]; canApprove: boolean }) {
  const router = useRouter();
  const idem = useIdempotencyKey();
  const [open, setOpen] = React.useState(false);
  const [f, setF] = React.useState({ material_id: "", direction: "IN" as "IN" | "OUT", qty: "", reason: "", location_id: locations.find((l) => l.code === "WH05")?.id ?? "" });
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [rej, setRej] = React.useState<Row | null>(null);

  const decide = async (r: Row, ok: boolean, why?: string) => {
    const res = await approveAdjustmentAction(r.id, ok, why);
    if (!res.ok) { toast.error(res.error); throw new Error(); }
    toast.success(ok ? `${r.adjustment_no} diposting` : `${r.adjustment_no} ditolak`); router.refresh();
  };
  const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: "adjustment_no", header: "No", cell: (c) => <span className="font-mono text-xs font-semibold">{c.getValue() as string}</span> },
    { accessorKey: "adjusted_at", header: "Waktu", cell: (c) => <span className="text-xs">{fmtDateTime(c.getValue() as string)}</span> },
    { id: "loc", header: "Lokasi", accessorFn: (r) => r.locations.code },
    { id: "mat", header: "Material", accessorFn: (r) => r.materials.material_code, cell: (c) => <span className="font-mono text-xs">{c.getValue() as string}</span> },
    { accessorKey: "direction", header: "In/Out", cell: (c) => <Badge tone={c.getValue() === "IN" ? "success" : "danger"}>{c.getValue() as string}</Badge> },
    { accessorKey: "qty", header: "Qty", meta: { align: "right" }, cell: (c) => fmtQty(c.getValue() as number, c.row.original.materials.base_uom) },
    { accessorKey: "source", header: "Source" },
    { accessorKey: "reason", header: "Alasan", cell: (c) => <span className="block max-w-64 truncate" title={c.getValue() as string}>{c.getValue() as string}</span> },
    { accessorKey: "status", header: "Status", cell: (c) => <StatusBadge status={c.getValue() as string} /> },
    { id: "act", header: "", cell: (c) => (canApprove && c.row.original.status === "PENDING_APPROVAL" ? (
      <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="success" onClick={() => decide(c.row.original, true).catch(() => {})}><Check /> Approve</Button>
        <Button size="sm" variant="ghost" onClick={() => setRej(c.row.original)}><X className="text-danger" /></Button>
      </div>) : null) },
  ];
  const submit = async () => {
    setErr(null);
    if (!f.material_id || !(Number(f.qty) > 0) || !f.reason.trim()) return setErr("Material, qty > 0 dan alasan wajib diisi");
    setBusy(true); const r = await requestAdjustmentAction({ idempotency_key: idem.key, material_id: f.material_id, direction: f.direction, qty: Number(f.qty), reason: f.reason, location_id: f.location_id }); setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`${r.data.adjustment_no} tersimpan · stok diperbarui`); idem.renew(); setOpen(false); setF({ ...f, material_id: "", qty: "", reason: "" }); router.refresh();
  };
  return (
    <>
      <Card><DataTable columns={columns} data={rows} searchPlaceholder="Cari adjustment…" toolbar={<Button size="sm" onClick={() => setOpen(true)}><Plus /> Request adjustment</Button>} emptyTitle="Belum ada adjustment" /></Card>
      <Modal open={open} onOpenChange={setOpen} title="Request stock adjustment" footer={<Button loading={busy} onClick={submit}>Ajukan</Button>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lokasi"><NativeSelect value={f.location_id} onChange={(e) => setF({ ...f, location_id: e.target.value })}>{locations.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</NativeSelect></Field>
          <Field label="Arah"><NativeSelect value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value as "IN" | "OUT" })}><option value="IN">Adjustment In (+)</option><option value="OUT">Adjustment Out (−)</option></NativeSelect></Field>
          <Field label="Material" required className="sm:col-span-2"><Combobox options={materials.map((m) => ({ value: m.id, label: m.material_code, sublabel: m.description }))} value={f.material_id} onChange={(v) => setF({ ...f, material_id: v })} /></Field>
          <Field label={`Qty (${materials.find((m) => m.id === f.material_id)?.base_uom ?? "UOM"})`} required><Input type="number" min="0" step="any" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field>
          <Field label="Alasan" required><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        </div>
        {err && <div className="mt-3"><ErrorState message={err} /></div>}
      </Modal>
      <ConfirmDialog open={!!rej} onOpenChange={(o) => !o && setRej(null)} title={`Reject ${rej?.adjustment_no}`} requireReason tone="danger" onConfirm={(r) => decide(rej!, false, r)} />
    </>
  );
}
