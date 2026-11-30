"use client";

import * as React from "react";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { Button, Card, CardHeader, Input, Textarea } from "@/components/ui/primitives";
import { saveSettingAction, saveShiftAction, saveDocTypeAction } from "./actions";

interface Setting { key: string; value: unknown; description: string | null }
const LONG = new Set(["email_body_template"]);
const BOOL = new Set(["email_auto_send_after_approval", "transfer_creates_mr"]);
const READONLY = new Set(["timezone", "warehouse_code"]);

const toStr = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : JSON.stringify(v));

function SettingRow({ s }: { s: Setting }) {
  const [v, setV] = React.useState(toStr(s.value));
  const [busy, setBusy] = React.useState(false);
  const save = async (val = v) => { setBusy(true); const r = await saveSettingAction(s.key, val); setBusy(false); if (r.ok) toast.success("Tersimpan"); else toast.error(r.error); };
  return (
    <div className="grid gap-2 border-b border-border px-4 py-3 last:border-0 sm:grid-cols-[1fr_2fr_auto] sm:items-center">
      <div><div className="font-mono text-xs font-semibold">{s.key}</div><div className="text-xs text-muted">{s.description}</div></div>
      {READONLY.has(s.key) ? <div className="text-sm">{v} <span className="text-xs text-muted">(tetap)</span></div>
        : BOOL.has(s.key) ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v === "true"} onChange={(e) => { const nv = String(e.target.checked); setV(nv); save(nv); }} /> {v === "true" ? "Aktif" : "Nonaktif"}</label>
        : LONG.has(s.key) ? <Textarea value={v} onChange={(e) => setV(e.target.value)} className="min-h-40 font-mono text-xs" />
        : <Input value={v} onChange={(e) => setV(e.target.value)} />}
      {!READONLY.has(s.key) && !BOOL.has(s.key) ? <Button size="sm" variant="outline" loading={busy} onClick={() => save()}><Save /></Button> : <span />}
    </div>
  );
}

export function SettingsForms({ settings, shifts, docs }: { settings: Setting[]; shifts: { shift_no: number; name: string; start_time: string; end_time: string }[]; docs: { code: string; name: string; prefix: string; pattern: string }[] }) {
  return (
    <>
      <Card><CardHeader title="Parameter operasional" description="Placeholder email: {FillUpNumber}, {VendorName}" />{settings.map((s) => <SettingRow key={s.key} s={s} />)}</Card>
      <Card>
        <CardHeader title="Definisi shift" description="Shift yang melewati tengah malam ikut operational date saat shift dimulai." />
        {shifts.map((s) => <ShiftRow key={s.shift_no} s={s} />)}
      </Card>
      <Card>
        <CardHeader title="Penomoran dokumen" description="Token: {PREFIX} {WH} {YYYYMM} {YYYY} {SEQ:n}. Urutan dibuat di database (aman untuk transaksi bersamaan)." />
        {docs.map((d) => <DocRow key={d.code} d={d} />)}
      </Card>
    </>
  );
}

function ShiftRow({ s }: { s: { shift_no: number; name: string; start_time: string; end_time: string } }) {
  const [f, setF] = React.useState({ name: s.name, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) });
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-0">
      <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="w-40" />
      <Input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className="w-32" /> <span>–</span>
      <Input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} className="w-32" />
      <Button size="sm" variant="outline" onClick={async () => { const r = await saveShiftAction(s.shift_no, f.start, f.end, f.name); if (r.ok) toast.success("Shift disimpan"); else toast.error(r.error); }}><Save /></Button>
    </div>
  );
}

function DocRow({ d }: { d: { code: string; name: string; prefix: string; pattern: string } }) {
  const [f, setF] = React.useState({ prefix: d.prefix, pattern: d.pattern });
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-0">
      <span className="w-36 text-sm font-medium">{d.name}</span>
      <Input value={f.prefix} onChange={(e) => setF({ ...f, prefix: e.target.value.toUpperCase() })} className="w-24 font-mono" />
      <Input value={f.pattern} onChange={(e) => setF({ ...f, pattern: e.target.value })} className="w-80 font-mono text-xs" />
      <Button size="sm" variant="outline" onClick={async () => { const r = await saveDocTypeAction(d.code, f.prefix, f.pattern); if (r.ok) toast.success("Format disimpan"); else toast.error(r.error); }}><Save /></Button>
    </div>
  );
}
