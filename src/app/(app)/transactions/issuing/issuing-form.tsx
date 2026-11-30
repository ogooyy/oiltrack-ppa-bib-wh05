"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Plus, Trash2, CheckCircle2, AlertTriangle, RotateCcw, FileStack } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, Textarea, ErrorState, NativeSelect, StatusBadge } from "@/components/ui/primitives";
import { Combobox } from "@/components/ui/overlays";
import { useDraft, useIdempotencyKey } from "@/lib/client-hooks";
import { postIssuingAction } from "../actions";
import { fmtQty, cn } from "@/lib/utils";

interface Dept { id: string; code: string; name: string; cost_center: string | null }
interface Stock { material_id: string; material_code: string; description: string; uom: string; current_qty: number; safety_stock: number | null; stock_status: string; is_active: boolean }
interface Loc { id: string; code: string; name: string }
interface Line { key: string; material_id: string; requested_qty: string; issued_qty: string; notes: string }
interface Draft { department_id: string; destination_location_id: string; destination_text: string; requester_name: string; employee_id: string; equipment_no: string; cost_center: string; work_order_no: string; pic_name: string; purpose: string; remarks: string; lines: Line[] }

const newLine = (): Line => ({ key: crypto.randomUUID(), material_id: "", requested_qty: "", issued_qty: "", notes: "" });
const n = (v: string) => (v.trim() === "" ? 0 : Number(v));

export function IssuingForm({ departments, stock, locations, defaultPic }: { departments: Dept[]; stock: Stock[]; locations: Loc[]; defaultPic: string }) {
  const initial = React.useMemo<Draft>(() => ({ department_id: "", destination_location_id: "", destination_text: "", requester_name: "", employee_id: "", equipment_no: "", cost_center: "", work_order_no: "", pic_name: defaultPic, purpose: "", remarks: "", lines: [newLine()] }), [defaultPic]);
  const { value: d, setValue: setD, clear, restored } = useDraft<Draft>("issuing", initial);
  const idem = useIdempotencyKey();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<{ no: string; mr_no: string; mr_id: string } | null>(null);
  const sMap = React.useMemo(() => new Map(stock.map((s) => [s.material_id, s])), [stock]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setLine = (key: string, patch: Partial<Line>) => setD((p) => ({ ...p, lines: p.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));
  const used = new Set(d.lines.map((l) => l.material_id));

  const submit = async () => {
    setError(null);
    if (!d.department_id) return setError("Pilih departemen.");
    if (!d.requester_name.trim()) return setError("Isi nama requester.");
    for (const [i, l] of d.lines.entries()) {
      const s = sMap.get(l.material_id);
      if (!s) return setError(`Baris ${i + 1}: pilih material.`);
      if (n(l.issued_qty) <= 0) return setError(`Baris ${i + 1}: issued qty harus > 0.`);
      if (n(l.issued_qty) > Number(s.current_qty)) return setError(`Baris ${i + 1}: issued ${fmtQty(n(l.issued_qty), s.uom)} melebihi stok tersedia ${fmtQty(s.current_qty, s.uom)}.`);
    }
    setBusy(true);
    const res = await postIssuingAction({
      ...d, idempotency_key: idem.key,
      items: d.lines.map((l) => ({ material_id: l.material_id, requested_qty: n(l.requested_qty) || n(l.issued_qty), issued_qty: n(l.issued_qty), notes: l.notes })),
    });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    toast.success(`${res.data.issuing_no} terposting · ${res.data.mr_no} dibuat`);
    setDone({ no: res.data.issuing_no, mr_no: res.data.mr_no, mr_id: res.data.mr_id });
    clear(); idem.renew();
  };

  if (done) return (
    <Card className="p-8 text-center">
      <CheckCircle2 className="mx-auto size-12 text-success" />
      <h2 className="mt-3 text-lg font-semibold">Issuing {done.no} terposting</h2>
      <p className="mt-1 text-sm text-muted">Material Request <b>{done.mr_no}</b> dibuat otomatis dari data issuing ini.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={() => setDone(null)}><Plus /> Issuing baru</Button>
        <Button variant="outline" asChild><Link href={`/documents/mr/${done.mr_id}`}><FileStack /> Lihat MR</Link></Button>
      </div>
    </Card>
  );

  return (
    <div className="space-y-4">
      {restored && (
        <div className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Draft sebelumnya dipulihkan (belum diposting). <Button size="sm" variant="ghost" onClick={clear}><RotateCcw /> Kosongkan</Button>
        </div>
      )}
      <Card>
        <CardHeader title="Header" description="Nomor issuing & MR dibuat server saat posting." />
        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Requesting Department" required>
            <Combobox options={departments.map((x) => ({ value: x.id, label: x.code, sublabel: x.name }))} value={d.department_id}
              onChange={(v) => setD((p) => ({ ...p, department_id: v, cost_center: p.cost_center || departments.find((x) => x.id === v)?.cost_center || "" }))} placeholder="Pilih departemen"
              emptyText="Departemen belum ada — tambahkan di Master Data" />
          </Field>
          <Field label="Requester" required><Input value={d.requester_name} onChange={(e) => set("requester_name", e.target.value)} /></Field>
          <Field label="Employee ID"><Input value={d.employee_id} onChange={(e) => set("employee_id", e.target.value)} /></Field>
          <Field label="Unit / Equipment No"><Input value={d.equipment_no} onChange={(e) => set("equipment_no", e.target.value.toUpperCase())} /></Field>
          <Field label="Destination">
            <NativeSelect value={d.destination_location_id} onChange={(e) => set("destination_location_id", e.target.value)}>
              <option value="">— Langsung ke unit / lainnya —</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Lokasi (teks)"><Input value={d.destination_text} onChange={(e) => set("destination_text", e.target.value)} placeholder="mis. Pit 3, Workshop" /></Field>
          <Field label="Cost Center"><Input value={d.cost_center} onChange={(e) => set("cost_center", e.target.value)} /></Field>
          <Field label="Work Order"><Input value={d.work_order_no} onChange={(e) => set("work_order_no", e.target.value)} /></Field>
          <Field label="PIC Issuing"><Input value={d.pic_name} onChange={(e) => set("pic_name", e.target.value)} /></Field>
          <Field label="Purpose" className="sm:col-span-2 lg:col-span-3"><Input value={d.purpose} onChange={(e) => set("purpose", e.target.value)} placeholder="mis. PM 250 jam, top up hydraulic" /></Field>
          <Field label="Remarks" className="sm:col-span-2 lg:col-span-3"><Textarea value={d.remarks} onChange={(e) => set("remarks", e.target.value)} className="min-h-14" /></Field>
        </div>
      </Card>

      {d.lines.map((l, i) => {
        const s = sMap.get(l.material_id);
        const issued = n(l.issued_qty);
        const after = s ? Number(s.current_qty) - issued : 0;
        const over = s ? issued > Number(s.current_qty) : false;
        const belowSafety = s && s.safety_stock !== null && after < Number(s.safety_stock) && !over;
        return (
          <Card key={l.key}>
            <CardHeader title={`Material #${i + 1}`} actions={d.lines.length > 1 && <Button size="sm" variant="ghost" onClick={() => set("lines", d.lines.filter((x) => x.key !== l.key))} aria-label="Hapus baris"><Trash2 className="text-danger" /></Button>} />
            <div className="grid grid-cols-2 gap-4 p-4 lg:grid-cols-6">
              <Field label="Material" required className="col-span-2 lg:col-span-3">
                <Combobox options={stock.filter((x) => x.is_active).map((x) => ({ value: x.material_id, label: x.material_code, sublabel: `${x.description} · stok ${fmtQty(x.current_qty, x.uom)}`, disabled: (used.has(x.material_id) && x.material_id !== l.material_id) || Number(x.current_qty) <= 0 }))}
                  value={l.material_id} onChange={(v) => setLine(l.key, { material_id: v })} placeholder="Cari material" />
              </Field>
              <Field label="Requested"><Input type="number" inputMode="decimal" min="0" step="any" value={l.requested_qty} onChange={(e) => setLine(l.key, { requested_qty: e.target.value, issued_qty: l.issued_qty || e.target.value })} /></Field>
              <Field label={`Issued (${s?.uom ?? "UOM"})`} required error={over ? "Melebihi stok tersedia" : undefined}>
                <Input type="number" inputMode="decimal" min="0" step="any" value={l.issued_qty} aria-invalid={over} onChange={(e) => setLine(l.key, { issued_qty: e.target.value })} />
              </Field>
              <Field label="Catatan"><Input value={l.notes} onChange={(e) => setLine(l.key, { notes: e.target.value })} /></Field>
              {s && (
                <div className="col-span-2 grid grid-cols-3 gap-2 rounded-md bg-surface-2 p-3 text-xs lg:col-span-6 sm:grid-cols-4">
                  <div><div className="text-muted">Available</div><div className="font-semibold num">{fmtQty(s.current_qty, s.uom)}</div></div>
                  <div><div className="text-muted">Safety stock</div><div className="font-semibold num">{fmtQty(s.safety_stock, s.uom)}</div></div>
                  <div><div className="text-muted">Projected remaining</div><div className={cn("font-semibold num", over ? "text-danger" : belowSafety ? "text-warning" : "")}>{fmtQty(after, s.uom)}</div></div>
                  <div className="hidden sm:block"><div className="text-muted">Status</div><StatusBadge status={s.stock_status} /></div>
                  {belowSafety && <div className="col-span-3 flex items-center gap-2 font-medium text-warning sm:col-span-4"><AlertTriangle className="size-4" /> Stok setelah issuing berada di bawah safety stock.</div>}
                </div>
              )}
            </div>
          </Card>
        );
      })}
      <Button variant="outline" onClick={() => set("lines", [...d.lines, newLine()])}><Plus /> Tambah material</Button>
      {error && <ErrorState message={error} />}
      <div className="sticky bottom-0 -mx-3 flex items-center justify-between gap-3 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
        <span className="text-xs text-muted">Stok divalidasi ulang di database saat posting.</span>
        <Button size="lg" loading={busy} onClick={submit}>Posting Issuing</Button>
      </div>
    </div>
  );
}
