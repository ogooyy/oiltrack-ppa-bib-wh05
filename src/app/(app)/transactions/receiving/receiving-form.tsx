"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Plus, Trash2, CheckCircle2, AlertTriangle, Wand2, RotateCcw } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, Textarea, ErrorState, NativeSelect } from "@/components/ui/primitives";
import { Combobox, ConfirmDialog } from "@/components/ui/overlays";
import { FilePicker } from "@/components/attachments";
import { useDraft, useIdempotencyKey, uploadAttachments } from "@/lib/client-hooks";
import { postReceivingAction, checkDuplicateDoAction } from "../actions";
import { fmtQty, fmtDate, cn } from "@/lib/utils";

interface Vendor { id: string; code: string; name: string }
interface Material { id: string; material_code: string; description: string; base_uom: string; packaging_type: string | null; packaging_capacity: number | null }
interface Outst { fillup_item_id: string; fillup_id: string; fillup_no: string; vendor_id: string; material_id: string; outstanding_qty: number; uom: string; due_date: string | null }
interface ContainerRow { id: string; container_type: string; serial_no: string; owner_vendor_id: string }

interface Line { key: string; material_id: string; received_qty: string; rejected_qty: string; packaging_count: string; container_id: string; batch_no: string; notes: string; non_fillup_reason: string; alloc: Record<string, string> }
interface Draft { vendor_id: string; vendor_do_no: string; po_no: string; vehicle_no: string; driver_name: string; receiver_name: string; remarks: string; lines: Line[] }

const newLine = (): Line => ({ key: crypto.randomUUID(), material_id: "", received_qty: "", rejected_qty: "0", packaging_count: "", container_id: "", batch_no: "", notes: "", non_fillup_reason: "", alloc: {} });
const n = (v: string) => (v.trim() === "" ? 0 : Number(v));

export function ReceivingForm({ vendors, materials, outstanding, containers, defaultReceiver }: { vendors: Vendor[]; materials: Material[]; outstanding: Outst[]; containers: ContainerRow[]; defaultReceiver: string }) {
  const initial = React.useMemo<Draft>(() => ({ vendor_id: "", vendor_do_no: "", po_no: "", vehicle_no: "", driver_name: "", receiver_name: defaultReceiver, remarks: "", lines: [newLine()] }), [defaultReceiver]);
  const { value: d, setValue: setD, clear, restored } = useDraft<Draft>("receiving", initial);
  const idem = useIdempotencyKey();
  const [doFiles, setDoFiles] = React.useState<File[]>([]);
  const [photos, setPhotos] = React.useState<File[]>([]);
  const [dupDo, setDupDo] = React.useState<{ receiving_no: string; received_at: string }[]>([]);
  const [confirmDup, setConfirmDup] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<{ id: string; no: string } | null>(null);

  const matMap = React.useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const vendorOutst = outstanding.filter((o) => o.vendor_id === d.vendor_id);
  const vendorContainers = containers.filter((c) => c.owner_vendor_id === d.vendor_id);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setLine = (key: string, patch: Partial<Line>) => setD((p) => ({ ...p, lines: p.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));

  // FIFO auto-allocation of accepted qty to the oldest outstanding Fill Up lines of this vendor+material
  const autoAlloc = (l: Line, accepted: number): Record<string, string> => {
    let left = accepted; const out: Record<string, string> = {};
    for (const o of vendorOutst.filter((x) => x.material_id === l.material_id)) {
      if (left <= 0) break;
      const take = Math.min(left, Number(o.outstanding_qty));
      out[o.fillup_item_id] = String(take); left -= take;
    }
    return out;
  };

  React.useEffect(() => { setDupDo([]); }, [d.vendor_id, d.vendor_do_no]);
  const checkDo = async () => { if (d.vendor_id && d.vendor_do_no.trim()) setDupDo(await checkDuplicateDoAction(d.vendor_id, d.vendor_do_no)); };

  const lineCalc = d.lines.map((l) => {
    const rec = n(l.received_qty), rej = n(l.rejected_qty), acc = rec - rej;
    const allocSum = Object.values(l.alloc).reduce((s, v) => s + n(v), 0);
    return { acc, allocSum, unallocated: acc - allocSum };
  });

  const submit = async (confirmDuplicate = false) => {
    setError(null);
    if (!d.vendor_id) return setError("Pilih vendor.");
    for (const [i, l] of d.lines.entries()) {
      const c = lineCalc[i];
      if (!l.material_id) return setError(`Baris ${i + 1}: pilih material.`);
      if (n(l.received_qty) <= 0) return setError(`Baris ${i + 1}: received qty harus > 0.`);
      if (c.acc < 0) return setError(`Baris ${i + 1}: rejected melebihi received.`);
      if (c.allocSum > c.acc + 1e-9) return setError(`Baris ${i + 1}: alokasi Fill Up melebihi accepted qty.`);
      if (c.unallocated > 1e-9 && !l.non_fillup_reason.trim()) return setError(`Baris ${i + 1}: ${fmtQty(c.unallocated)} tidak dialokasikan ke Fill Up — isi alasan penerimaan non-Fill Up.`);
    }
    setBusy(true);
    const payload = {
      idempotency_key: idem.key, vendor_id: d.vendor_id, vendor_do_no: d.vendor_do_no, po_no: d.po_no, vehicle_no: d.vehicle_no, driver_name: d.driver_name,
      receiver_name: d.receiver_name, remarks: d.remarks, confirm_duplicate_do: confirmDuplicate,
      items: d.lines.map((l, i) => ({
        material_id: l.material_id, received_qty: n(l.received_qty), accepted_qty: lineCalc[i].acc, rejected_qty: n(l.rejected_qty),
        packaging_type: matMap.get(l.material_id)?.packaging_type ?? undefined, packaging_count: l.packaging_count === "" ? "" : n(l.packaging_count),
        container_id: l.container_id, batch_no: l.batch_no, notes: l.notes, non_fillup_reason: l.non_fillup_reason,
        allocations: Object.entries(l.alloc).filter(([, v]) => n(v) > 0).map(([fillup_item_id, v]) => ({ fillup_item_id, qty: n(v) })),
      })),
    };
    const res = await postReceivingAction(payload);
    if (!res.ok) {
      setBusy(false);
      if (res.code === "DUPLICATE_DO") { await checkDo(); setConfirmDup(true); return; }
      return setError(res.error);
    }
    const errs = [
      ...(doFiles.length ? await uploadAttachments("RECEIVING", res.data.id, doFiles, "DO") : []),
      ...(photos.length ? await uploadAttachments("RECEIVING", res.data.id, photos, "PHOTO") : []),
    ];
    setBusy(false);
    if (errs.length) toast.warning(`Receiving tersimpan, tetapi sebagian lampiran gagal: ${errs.join("; ")}`);
    toast.success(`${res.data.receiving_no} berhasil diposting${res.data.duplicate ? " (sudah pernah tersimpan)" : ""}`);
    setDone({ id: res.data.id, no: res.data.receiving_no });
    clear(); idem.renew(); setDoFiles([]); setPhotos([]);
  };

  if (done) return (
    <Card className="p-8 text-center">
      <CheckCircle2 className="mx-auto size-12 text-success" />
      <h2 className="mt-3 text-lg font-semibold">Receiving {done.no} terposting</h2>
      <p className="mt-1 text-sm text-muted">Stok, outstanding Fill Up, histori shift dan audit log sudah diperbarui.</p>
      <div className="mt-6 flex justify-center gap-2">
        <Button onClick={() => setDone(null)}><Plus /> Receiving baru</Button>
        <Button variant="outline" asChild><Link href={`/transactions/history?ref=${done.no}`}>Lihat transaksi</Link></Button>
      </div>
    </Card>
  );

  return (
    <div className="space-y-4">
      {restored && (
        <div className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Draft sebelumnya dipulihkan dari perangkat ini (belum diposting).
          <Button size="sm" variant="ghost" onClick={clear}><RotateCcw /> Kosongkan</Button>
        </div>
      )}
      <Card>
        <CardHeader title="Header" description="Nomor receiving dibuat otomatis oleh server saat posting." />
        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Vendor" required>
            <Combobox options={vendors.map((v) => ({ value: v.id, label: v.code, sublabel: v.name }))} value={d.vendor_id}
              onChange={(v) => setD((p) => ({ ...p, vendor_id: v, lines: p.lines.map((l) => ({ ...l, alloc: {}, container_id: "" })) }))} placeholder="Pilih vendor" />
          </Field>
          <Field label="Vendor DO Number" required error={dupDo.length ? `DO ini sudah dipakai di ${dupDo.map((x) => x.receiving_no).join(", ")}` : undefined}>
            <Input value={d.vendor_do_no} onChange={(e) => set("vendor_do_no", e.target.value)} onBlur={checkDo} aria-invalid={dupDo.length > 0} />
          </Field>
          <Field label="PO Number"><Input value={d.po_no} onChange={(e) => set("po_no", e.target.value)} /></Field>
          <Field label="Vehicle Number"><Input value={d.vehicle_no} onChange={(e) => set("vehicle_no", e.target.value.toUpperCase())} /></Field>
          <Field label="Driver"><Input value={d.driver_name} onChange={(e) => set("driver_name", e.target.value)} /></Field>
          <Field label="Receiver / PIC"><Input value={d.receiver_name} onChange={(e) => set("receiver_name", e.target.value)} /></Field>
          <Field label="Remarks" className="sm:col-span-2 lg:col-span-3"><Textarea value={d.remarks} onChange={(e) => set("remarks", e.target.value)} className="min-h-14" /></Field>
          <div className="flex flex-wrap gap-6 sm:col-span-2 lg:col-span-3">
            <FilePicker label="Upload Delivery Order" files={doFiles} onChange={setDoFiles} />
            <FilePicker label="Foto penerimaan" files={photos} onChange={setPhotos} accept="image/*" capture />
          </div>
        </div>
      </Card>

      {d.lines.map((l, i) => {
        const m = matMap.get(l.material_id); const c = lineCalc[i];
        const fuLines = vendorOutst.filter((o) => o.material_id === l.material_id);
        return (
          <Card key={l.key}>
            <CardHeader title={`Material #${i + 1}`} actions={d.lines.length > 1 && <Button size="sm" variant="ghost" onClick={() => set("lines", d.lines.filter((x) => x.key !== l.key))} aria-label="Hapus baris"><Trash2 className="text-danger" /></Button>} />
            <div className="grid grid-cols-2 gap-4 p-4 lg:grid-cols-6">
              <Field label="Material" required className="col-span-2 lg:col-span-3">
                <Combobox options={materials.map((x) => ({ value: x.id, label: x.material_code, sublabel: x.description }))} value={l.material_id}
                  onChange={(v) => setLine(l.key, { material_id: v, alloc: {} })} placeholder="Cari material" />
              </Field>
              <Field label={`Received (${m?.base_uom ?? "UOM"})`} required><Input inputMode="decimal" type="number" min="0" step="any" value={l.received_qty}
                onChange={(e) => { const rec = e.target.value; setLine(l.key, { received_qty: rec, alloc: autoAlloc(l, n(rec) - n(l.rejected_qty)) }); }} /></Field>
              <Field label="Rejected"><Input inputMode="decimal" type="number" min="0" step="any" value={l.rejected_qty}
                onChange={(e) => { const rej = e.target.value; setLine(l.key, { rejected_qty: rej, alloc: autoAlloc(l, n(l.received_qty) - n(rej)) }); }} /></Field>
              <Field label="Accepted"><div className={cn("flex h-10 items-center rounded-md bg-surface-2 px-3 text-sm font-semibold num", c.acc < 0 && "text-danger")}>{fmtQty(c.acc, m?.base_uom)}</div></Field>
              <Field label={`Jumlah kemasan${m?.packaging_type ? ` (${m.packaging_type})` : ""}`}><Input inputMode="numeric" type="number" min="0" value={l.packaging_count} onChange={(e) => setLine(l.key, { packaging_count: e.target.value })} /></Field>
              <Field label="IBC / Grease Tank" className="col-span-2">
                <NativeSelect value={l.container_id} onChange={(e) => setLine(l.key, { container_id: e.target.value })} disabled={!d.vendor_id}>
                  <option value="">— Tidak ada —</option>
                  {vendorContainers.map((x) => <option key={x.id} value={x.id}>{x.container_type === "IBC" ? "IBC" : "GT"} {x.serial_no}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Batch No"><Input value={l.batch_no} onChange={(e) => setLine(l.key, { batch_no: e.target.value })} /></Field>
              <Field label="Catatan" className="col-span-2"><Input value={l.notes} onChange={(e) => setLine(l.key, { notes: e.target.value })} /></Field>
            </div>
            {l.material_id && d.vendor_id && (
              <div className="border-t border-border p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">Alokasi ke Fill Up outstanding</h4>
                  {fuLines.length > 0 && <Button size="sm" variant="ghost" onClick={() => setLine(l.key, { alloc: autoAlloc(l, c.acc) })}><Wand2 /> Auto FIFO</Button>}
                </div>
                {fuLines.length === 0 ? <p className="text-sm text-muted">Tidak ada Fill Up outstanding untuk vendor & material ini.</p> : (
                  <div className="space-y-2">{fuLines.map((o) => (
                    <div key={o.fillup_item_id} className="flex flex-wrap items-center gap-3 text-sm">
                      <span className="w-48 font-mono text-xs font-semibold">{o.fillup_no}</span>
                      <span className="text-muted">Outstanding {fmtQty(o.outstanding_qty, o.uom)} · due {fmtDate(o.due_date)}</span>
                      <Input className="ml-auto h-9 w-32" type="number" min="0" step="any" max={o.outstanding_qty} inputMode="decimal" value={l.alloc[o.fillup_item_id] ?? ""}
                        onChange={(e) => setLine(l.key, { alloc: { ...l.alloc, [o.fillup_item_id]: e.target.value } })} />
                    </div>
                  ))}</div>
                )}
                {c.unallocated > 1e-9 && (
                  <Field label={`Alasan penerimaan non-Fill Up (${fmtQty(c.unallocated, m?.base_uom)} tidak dialokasikan)`} required className="mt-3">
                    <Input value={l.non_fillup_reason} onChange={(e) => setLine(l.key, { non_fillup_reason: e.target.value })} placeholder="mis. kelebihan kirim disetujui SPV, pengiriman spot, retur…" />
                  </Field>
                )}
              </div>
            )}
          </Card>
        );
      })}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => set("lines", [...d.lines, newLine()])}><Plus /> Tambah material</Button>
      </div>
      {error && <ErrorState message={error} />}
      <div className="sticky bottom-0 -mx-3 flex items-center justify-between gap-3 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
        <span className="text-xs text-muted">{d.lines.length} baris · accepted {lineCalc.map((c, i) => fmtQty(c.acc, matMap.get(d.lines[i].material_id)?.base_uom)).join(" + ")}</span>
        <Button size="lg" loading={busy} onClick={() => submit(false)}>Posting Receiving</Button>
      </div>

      <ConfirmDialog open={confirmDup} onOpenChange={setConfirmDup} title="Nomor DO sudah pernah diposting" tone="danger" confirmLabel="Tetap posting"
        description={<div className="flex gap-2"><AlertTriangle className="size-5 shrink-0 text-warning" /><span>DO <b>{d.vendor_do_no}</b> dari vendor ini sudah ada di {dupDo.map((x) => x.receiving_no).join(", ") || "transaksi lain"}. Pastikan ini bukan input ganda sebelum melanjutkan.</span></div>}
        onConfirm={() => submit(true)} />
    </div>
  );
}
