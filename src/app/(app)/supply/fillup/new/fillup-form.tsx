"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, NativeSelect, Textarea, ErrorState, StatusBadge } from "@/components/ui/primitives";
import { Combobox } from "@/components/ui/overlays";
import { useIdempotencyKey } from "@/lib/client-hooks";
import { saveFillupAction, fillupTransitionAction } from "../../actions";
import { fmtQty, todayWita } from "@/lib/utils";

interface Vendor { id: string; code: string; name: string; lead_time_days: number | null }
interface Sugg { material_id: string; material_code: string; description: string; uom: string; current_stock: number; safety_stock: number | null; reorder_point: number | null; max_stock: number | null; avg_daily_consumption: number | null; open_outstanding: number; suggested_qty: number | null; has_active_fillup: boolean; preferred_vendor_id: string | null }

export function FillupForm({ vendors, suggestions }: { vendors: Vendor[]; suggestions: Sugg[] }) {
  const router = useRouter();
  const idem = useIdempotencyKey();
  const [vendor, setVendor] = React.useState("");
  const [eta, setEta] = React.useState("");
  const [priority, setPriority] = React.useState("NORMAL");
  const [remarks, setRemarks] = React.useState("");
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [showAll, setShowAll] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => { const v = vendors.find((x) => x.id === vendor); if (v?.lead_time_days && !eta) setEta(todayWita(v.lead_time_days)); }, [vendor, vendors, eta]);
  const list = suggestions.filter((s) => showAll || !vendor || s.preferred_vendor_id === vendor || qty[s.material_id]);
  const needs = (s: Sugg) => s.reorder_point !== null && Number(s.current_stock) <= Number(s.reorder_point);
  const items = Object.entries(qty).filter(([, v]) => Number(v) > 0).map(([material_id, v]) => ({ material_id, requested_qty: Number(v), suggested_qty: suggestions.find((s) => s.material_id === material_id)?.suggested_qty ?? null }));
  const overOrder = items.filter((i) => suggestions.find((s) => s.material_id === i.material_id)?.has_active_fillup);

  const save = async (submit: boolean) => {
    setErr(null);
    if (!vendor) return setErr("Pilih vendor");
    if (!items.length) return setErr("Isi requested qty minimal satu material");
    setBusy(submit ? "submit" : "draft");
    const r = await saveFillupAction({ idempotency_key: idem.key, vendor_id: vendor, eta_date: eta, priority, remarks, items });
    if (!r.ok) { setBusy(null); return setErr(r.error); }
    if (submit) { const t = await fillupTransitionAction(r.data.id, "SUBMIT"); if (!t.ok) { setBusy(null); toast.error(t.error); router.push(`/supply/fillup/${r.data.id}`); return; } }
    toast.success(submit ? "Fill Up diajukan untuk approval" : "Draft tersimpan");
    router.push(`/supply/fillup/${r.data.id}`);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Header" />
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Vendor" required><Combobox options={vendors.map((v) => ({ value: v.id, label: v.code, sublabel: v.name }))} value={vendor} onChange={setVendor} /></Field>
          <Field label="Requested delivery / ETA"><Input type="date" value={eta} min={todayWita()} onChange={(e) => setEta(e.target.value)} /></Field>
          <Field label="Priority"><NativeSelect value={priority} onChange={(e) => setPriority(e.target.value)}>{["LOW", "NORMAL", "HIGH", "URGENT"].map((p) => <option key={p}>{p}</option>)}</NativeSelect></Field>
          <Field label="Warehouse"><div className="flex h-10 items-center text-sm font-medium">WH05 · Jobsite BIB</div></Field>
          <Field label="Remarks" className="sm:col-span-2 lg:col-span-4"><Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} className="min-h-14" /></Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Material" description={vendor ? "Default: material dengan preferred vendor ini." : "Pilih vendor untuk memfilter material."}
          actions={<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Tampilkan semua material</label>} />
        <div className="max-h-[60vh] overflow-auto scroll-thin">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-2 text-[11px] uppercase text-muted"><tr>{["Material", "Current", "Safety", "Avg/day", "Outstanding", "Max", "Suggested", "Requested"].map((h, i) => <th key={h} className={`whitespace-nowrap px-3 py-2 font-semibold ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.material_id} className="border-b border-border">
                <td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{s.material_code}</span> <span className="text-xs text-muted">{s.description}</span>
                  {needs(s) && <span className="ml-2"><StatusBadge status="LOW_STOCK" /></span>}
                  {s.has_active_fillup && <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-semibold text-warning"><AlertTriangle className="size-3" /> ada Fill Up aktif</span>}</td>
                <td className="px-3 py-2 text-right num">{fmtQty(s.current_stock, s.uom)}</td><td className="px-3 py-2 text-right num">{fmtQty(s.safety_stock)}</td>
                <td className="px-3 py-2 text-right num">{fmtQty(s.avg_daily_consumption)}</td><td className="px-3 py-2 text-right num">{fmtQty(s.open_outstanding)}</td>
                <td className="px-3 py-2 text-right num">{fmtQty(s.max_stock)}</td>
                <td className="px-3 py-2 text-right num">{s.suggested_qty === null ? <span className="text-xs text-muted">max belum diisi</span> :
                  <button className="font-semibold text-navy-2 underline-offset-2 hover:underline dark:text-accent" onClick={() => setQty({ ...qty, [s.material_id]: String(s.suggested_qty) })}>{fmtQty(s.suggested_qty)}</button>}</td>
                <td className="w-32 px-3 py-2"><Input type="number" min="0" step="any" inputMode="decimal" className="h-9 text-right" value={qty[s.material_id] ?? ""} onChange={(e) => setQty({ ...qty, [s.material_id]: e.target.value })} /></td>
              </tr>
            ))}</tbody>
          </table>
          {list.length === 0 && <p className="p-6 text-center text-sm text-muted">Tidak ada material untuk vendor ini. Centang “Tampilkan semua material”.</p>}
        </div>
      </Card>
      {overOrder.length > 0 && <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"><AlertTriangle className="size-4 shrink-0" /> {overOrder.length} material sudah ada di Fill Up aktif lain. Periksa agar tidak over-order.</div>}
      {err && <ErrorState message={err} />}
      <div className="flex justify-end gap-2">
        <Button variant="outline" loading={busy === "draft"} disabled={!!busy} onClick={() => save(false)}>Simpan draft</Button>
        <Button loading={busy === "submit"} disabled={!!busy} onClick={() => save(true)}>Ajukan approval ({items.length})</Button>
      </div>
    </div>
  );
}
