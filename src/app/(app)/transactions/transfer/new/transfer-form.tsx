"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, NativeSelect, Textarea, ErrorState } from "@/components/ui/primitives";
import { Combobox } from "@/components/ui/overlays";
import { useDraft, useIdempotencyKey } from "@/lib/client-hooks";
import { createTransferAction } from "../../actions";
import { fmtQty } from "@/lib/utils";

interface Stock { material_id: string; material_code: string; description: string; uom: string; current_qty: number; is_active: boolean }
interface Line { key: string; material_id: string; qty: string; container_id: string; notes: string }
interface Draft { lube_station_id: string; requester_name: string; sender_name: string; receiver_name: string; driver_name: string; vehicle_no: string; remarks: string; lines: Line[] }
const nl = (): Line => ({ key: crypto.randomUUID(), material_id: "", qty: "", container_id: "", notes: "" });

export function TransferForm({ stations, stock, containers, stationMaterials, sender }: { stations: { id: string; code: string; name: string; pic_name: string | null }[]; stock: Stock[]; containers: { id: string; container_type: string; serial_no: string }[]; stationMaterials: { lube_station_id: string; material_id: string }[]; sender: string }) {
  const router = useRouter();
  const initial = React.useMemo<Draft>(() => ({ lube_station_id: "", requester_name: "", sender_name: sender, receiver_name: "", driver_name: "", vehicle_no: "", remarks: "", lines: [nl()] }), [sender]);
  const { value: d, setValue: setD, clear } = useDraft<Draft>("transfer", initial);
  const idem = useIdempotencyKey();
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const sMap = new Map(stock.map((s) => [s.material_id, s]));
  const [showAll, setShowAll] = React.useState(false);
  const allowed = React.useMemo(() => new Set(stationMaterials.filter((m) => m.lube_station_id === d.lube_station_id).map((m) => m.material_id)), [stationMaterials, d.lube_station_id]);
  const filtering = allowed.size > 0 && !showAll;
  const options = stock.filter((x) => x.is_active && Number(x.current_qty) > 0 && (!filtering || allowed.has(x.material_id) || d.lines.some((l) => l.material_id === x.material_id)))
    .map((x) => ({ value: x.material_id, label: x.material_code, sublabel: `${x.description} · ${fmtQty(x.current_qty, x.uom)}` }));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setLine = (k: string, p: Partial<Line>) => setD((x) => ({ ...x, lines: x.lines.map((l) => (l.key === k ? { ...l, ...p } : l)) }));

  const save = async () => {
    setErr(null);
    if (!d.lube_station_id) return setErr("Pilih lube station tujuan");
    for (const [i, l] of d.lines.entries()) { const s = sMap.get(l.material_id); if (!s) return setErr(`Baris ${i + 1}: pilih material`); if (!(Number(l.qty) > 0)) return setErr(`Baris ${i + 1}: qty harus > 0`); if (Number(l.qty) > Number(s.current_qty)) return setErr(`Baris ${i + 1}: melebihi stok WH05 (${fmtQty(s.current_qty, s.uom)})`); }
    setBusy(true);
    const r = await createTransferAction({ ...d, idempotency_key: idem.key, items: d.lines.map((l) => ({ material_id: l.material_id, qty: Number(l.qty), container_id: l.container_id, notes: l.notes })) });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`${r.data.transfer_no} tersimpan · stok WH05 → lube station sudah diperbarui`); clear(); idem.renew(); router.push(`/transactions/transfer/${r.data.id}`);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Header" />
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Origin"><div className="flex h-10 items-center text-sm font-medium">Warehouse WH05</div></Field>
          <Field label="Lube Station tujuan" required><Combobox options={stations.map((s) => ({ value: s.id, label: s.code, sublabel: s.name }))} value={d.lube_station_id}
            onChange={(v) => setD((p) => ({ ...p, lube_station_id: v, receiver_name: p.receiver_name || stations.find((s) => s.id === v)?.pic_name || "" }))} emptyText="Belum ada lube station — tambahkan di Master Data" /></Field>
          <Field label="Requester"><Input value={d.requester_name} onChange={(e) => set("requester_name", e.target.value)} /></Field>
          <Field label="Sender"><Input value={d.sender_name} onChange={(e) => set("sender_name", e.target.value)} /></Field>
          <Field label="Receiver"><Input value={d.receiver_name} onChange={(e) => set("receiver_name", e.target.value)} /></Field>
          <Field label="Driver"><Input value={d.driver_name} onChange={(e) => set("driver_name", e.target.value)} /></Field>
          <Field label="Vehicle"><Input value={d.vehicle_no} onChange={(e) => set("vehicle_no", e.target.value.toUpperCase())} /></Field>
          <Field label="Remarks" className="sm:col-span-2"><Textarea value={d.remarks} onChange={(e) => set("remarks", e.target.value)} className="min-h-10" /></Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Material" description={allowed.size > 0 ? (filtering ? `Menampilkan ${options.length} material terdaftar di lube station ini (yang ada stok WH05)` : "Menampilkan semua material") : undefined}
          actions={<div className="flex items-center gap-3">{allowed.size > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Semua material</label>}<Button size="sm" variant="outline" onClick={() => set("lines", [...d.lines, nl()])}><Plus /> Tambah</Button></div>} />
        <div className="space-y-3 p-4">{d.lines.map((l) => { const s = sMap.get(l.material_id); return (
          <div key={l.key} className="grid items-end gap-3 rounded-md border border-border p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
            <Field label="Material" hint={l.material_id && allowed.size > 0 && !allowed.has(l.material_id) ? "Tidak terdaftar di lube station ini" : undefined}><Combobox options={options} value={l.material_id} onChange={(v) => setLine(l.key, { material_id: v })} /></Field>
            <Field label={`Qty (${s?.uom ?? "UOM"})`} hint={s ? `Stok WH05 ${fmtQty(s.current_qty, s.uom)}` : undefined}><Input type="number" min="0" step="any" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></Field>
            <Field label="IBC / GT"><NativeSelect value={l.container_id} onChange={(e) => setLine(l.key, { container_id: e.target.value })}><option value="">—</option>{containers.map((c) => <option key={c.id} value={c.id}>{c.container_type === "IBC" ? "IBC" : "GT"} {c.serial_no}</option>)}</NativeSelect></Field>
            <Field label="Catatan"><Input value={l.notes} onChange={(e) => setLine(l.key, { notes: e.target.value })} /></Field>
            {d.lines.length > 1 && <Button size="icon" variant="ghost" onClick={() => set("lines", d.lines.filter((x) => x.key !== l.key))} aria-label="Hapus"><Trash2 className="text-danger" /></Button>}
          </div>); })}</div>
      </Card>
      {err && <ErrorState message={err} />}
      <div className="flex justify-end"><Button size="lg" loading={busy} onClick={save}>Simpan transfer (stok langsung terpotong)</Button></div>
    </div>
  );
}
