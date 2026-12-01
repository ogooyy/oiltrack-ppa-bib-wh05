"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lock, LockOpen, PlayCircle } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, Textarea, StatusBadge, EmptyState, NativeSelect } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/overlays";
import { openShiftAction, closeShiftAction, reopenShiftAction } from "./actions";
import { fmtDate, fmtDateTime, fmtQty } from "@/lib/utils";

interface Sum { material_id: string; material_code: string; description: string; uom: string; opening_qty: number; receiving_qty: number; issuing_qty: number; transfer_in_qty: number; transfer_out_qty: number; adjustment_in_qty: number; adjustment_out_qty: number; closing_qty: number }
interface Rec { id: string; operational_date: string; shift_no: number; status: string; pic_name: string | null; closed_at: string | null; version: number; handover_to: string | null; notes: string | null; handover_notes: string | null; reopen_reason: string | null }

export function ShiftView({ date, shiftNo, current, defs, summary, record, history, canOperate, canReopen, userName }: {
  date: string; shiftNo: number; current: { operational_date: string; shift_no: number }; defs: { shift_no: number; name: string; start_time: string; end_time: string }[];
  summary: Sum[]; record: Rec | null; history: Rec[]; canOperate: boolean; canReopen: boolean; userName: string;
}) {
  const router = useRouter();
  const [closeOpen, setCloseOpen] = React.useState(false);
  const [reopen, setReopen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState({ notes: "", handover: "", to: "" });
  const isCurrent = date === current.operational_date && shiftNo === current.shift_no;
  const go = (d: string, s: number) => router.push(`/shift?date=${d}&shift=${s}`);
  const def = defs.find((d) => d.shift_no === shiftNo);

  const open = async () => {
    setBusy(true); const r = await openShiftAction(date, shiftNo, userName); setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Shift dibuka"); router.refresh();
  };
  const close = async () => {
    let id = record?.id;
    setBusy(true);
    if (!id) { const r = await openShiftAction(date, shiftNo, userName); if (!r.ok) { setBusy(false); return toast.error(r.error); } id = r.data.id; }
    const r = await closeShiftAction(id, form.notes, form.handover, form.to); setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(`Shift ditutup · snapshot versi ${r.data.version}`); setCloseOpen(false); router.refresh();
  };

  const totals = summary.reduce<Record<string, { o: number; c: number; r: number; i: number }>>((a, s) => {
    const t = a[s.uom] ?? { o: 0, c: 0, r: 0, i: 0 };
    t.o += Number(s.opening_qty); t.c += Number(s.closing_qty); t.r += Number(s.receiving_qty); t.i += Number(s.issuing_qty); a[s.uom] = t; return a;
  }, {});

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Operational date"><Input type="date" value={date} onChange={(e) => go(e.target.value, shiftNo)} className="h-9 w-44" /></Field>
          <Field label="Shift"><NativeSelect value={shiftNo} onChange={(e) => go(date, Number(e.target.value))} className="h-9 w-48">
            {defs.map((d) => <option key={d.shift_no} value={d.shift_no}>{d.name} ({d.start_time.slice(0, 5)}–{d.end_time.slice(0, 5)})</option>)}
          </NativeSelect></Field>
          {!isCurrent && <Button size="sm" variant="ghost" onClick={() => go(current.operational_date, current.shift_no)}>Ke shift aktif</Button>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="text-sm">Status: <StatusBadge status={record?.status ?? "BELUM DIBUKA"} /></span>
            {record?.version ? <span className="text-xs text-muted">snapshot v{record.version}</span> : null}
            {canOperate && !record && <Button size="sm" variant="outline" loading={busy} onClick={open}><PlayCircle /> Open Shift</Button>}
            {canOperate && record?.status !== "CLOSED" && <Button size="sm" loading={busy} onClick={() => setCloseOpen(true)}><Lock /> Close Shift & Handover</Button>}
            {canReopen && record?.status === "CLOSED" && <Button size="sm" variant="outline" onClick={() => setReopen(true)}><LockOpen /> Reopen</Button>}
          </div>
        </div>
        {record && (
          <div className="mt-3 grid gap-2 border-t border-border pt-3 text-xs text-muted sm:grid-cols-4">
            <div>PIC: <b className="text-foreground">{record.pic_name ?? "—"}</b></div>
            <div>Closed: <b className="text-foreground">{fmtDateTime(record.closed_at)}</b></div>
            <div>Handover ke: <b className="text-foreground">{record.handover_to ?? "—"}</b></div>
            <div className="sm:col-span-4">{record.handover_notes && <>Handover: <span className="text-foreground">{record.handover_notes}</span></>} {record.reopen_reason && <span className="text-warning"> · Reopen: {record.reopen_reason}</span>}</div>
          </div>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(totals).map(([u, t]) => (
          <Card key={u} className="p-4 text-sm">
            <div className="text-[11px] font-semibold uppercase text-muted">Total {u}</div>
            <div className="mt-1 grid grid-cols-2 gap-1 num"><span className="text-muted">Opening</span><span className="text-right">{fmtQty(t.o)}</span><span className="text-muted">Receiving</span><span className="text-right text-success">+{fmtQty(t.r)}</span><span className="text-muted">Issuing</span><span className="text-right text-danger">−{fmtQty(t.i)}</span><span className="font-semibold">Closing</span><span className="text-right font-semibold">{fmtQty(t.c)}</span></div>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title={`Stok per material · ${def?.name ?? `Shift ${shiftNo}`} · ${fmtDate(date)}`} description={record?.status === "CLOSED" ? "Shift sudah ditutup: angka berasal dari ledger s/d akhir shift (sama dengan snapshot)." : "Belum ditutup: angka live dari ledger."} />
        {summary.length === 0 ? <EmptyState title="Belum ada stok tercatat" description="Posting opening stock atau receiving terlebih dahulu." /> : (
          <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm">
            <thead className="eyebrow border-b border-rule text-muted [&_th]:font-medium"><tr>{["Material", "UOM", "Opening", "Receiving", "Issuing", "Trf In", "Trf Out", "Adj In", "Adj Out", "Closing"].map((h, i) => <th key={h} className={`whitespace-nowrap px-3 py-2 font-semibold ${i > 1 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
            <tbody>{summary.map((s) => (
              <tr key={s.material_id} className="border-b border-border">
                <td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{s.material_code}</span> <span className="text-xs text-muted">{s.description}</span></td><td className="px-3 py-2">{s.uom}</td>
                {[s.opening_qty, s.receiving_qty, s.issuing_qty, s.transfer_in_qty, s.transfer_out_qty, s.adjustment_in_qty, s.adjustment_out_qty].map((v, i) => <td key={i} className="px-3 py-2 text-right num">{fmtQty(v)}</td>)}
                <td className="px-3 py-2 text-right font-semibold num">{fmtQty(s.closing_qty)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>

      <Card>
        <CardHeader title="Riwayat shift" description="Closing Shift 1 = Opening Shift 2; closing Shift 2 = opening Shift 1 hari berikutnya. Daily snapshot dibuat saat shift terakhir ditutup." />
        <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm"><thead className="eyebrow border-b border-rule text-muted [&_th]:font-medium"><tr>{["Op. Date", "Shift", "Status", "PIC", "Closed", "Ver", "Catatan"].map((h) => <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
          <tbody>{history.map((h) => (
            <tr key={h.id} onClick={() => go(h.operational_date, h.shift_no)} className="cursor-pointer border-b border-border hover:bg-surface-2/70">
              <td className="px-3 py-2">{fmtDate(h.operational_date)}</td><td className="px-3 py-2">{h.shift_no}</td><td className="px-3 py-2"><StatusBadge status={h.status} /></td>
              <td className="px-3 py-2">{h.pic_name}</td><td className="px-3 py-2 text-xs text-muted">{fmtDateTime(h.closed_at)}</td><td className="px-3 py-2">{h.version || "—"}</td>
              <td className="max-w-80 truncate px-3 py-2 text-xs text-muted">{h.notes}</td>
            </tr>
          ))}</tbody></table>
          {history.length === 0 && <EmptyState title="Belum ada shift tercatat" />}
        </div>
      </Card>

      <Modal open={closeOpen} onOpenChange={setCloseOpen} title={`Close ${def?.name ?? "shift"} · ${fmtDate(date)}`} description="Snapshot stok dibuat dari ledger. Setelah ditutup, operator tidak bisa posting ke shift ini."
        footer={<><Button variant="outline" onClick={() => setCloseOpen(false)}>Batal</Button><Button loading={busy} onClick={close}><Lock /> Tutup shift</Button></>}>
        <div className="space-y-3">
          <Field label="Shift notes"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <Field label="Handover ke"><Input value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} placeholder="Nama PIC shift berikutnya" /></Field>
          <Field label="Catatan handover"><Textarea value={form.handover} onChange={(e) => setForm({ ...form, handover: e.target.value })} /></Field>
          {isCurrent && <p className="text-xs text-warning">Shift ini masih berjalan. Transaksi baru di shift ini akan ditolak sampai supervisor melakukan reopen.</p>}
        </div>
      </Modal>
      <ConfirmDialog open={reopen} onOpenChange={setReopen} title="Reopen shift" requireReason confirmLabel="Reopen" tone="danger"
        description="Snapshot lama tetap disimpan. Saat shift ditutup kembali, snapshot versi baru dibuat dan menjadi versi aktif."
        onConfirm={async (reason) => { const r = await reopenShiftAction(record!.id, reason); if (!r.ok) { toast.error(r.error); throw new Error(); } toast.success("Shift dibuka kembali"); router.refresh(); }} />
    </div>
  );
}
