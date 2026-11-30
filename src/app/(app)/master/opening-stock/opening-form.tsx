"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Upload } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, NativeSelect, ErrorState, Badge } from "@/components/ui/primitives";
import { useIdempotencyKey } from "@/lib/client-hooks";
import { postOpeningAction, parseOpeningAction } from "./actions";

interface Mat { id: string; material_code: string; description: string; base_uom: string }

export function OpeningForm({ materials, existing, locations }: { materials: Mat[]; existing: string[]; locations: { id: string; code: string; name: string }[] }) {
  const router = useRouter();
  const idem = useIdempotencyKey();
  const [loc, setLoc] = React.useState(locations.find((l) => l.code === "WH05")?.id ?? locations[0]?.id ?? "");
  const [asOf, setAsOf] = React.useState("");
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const has = new Set(existing);
  const byCode = new Map(materials.map((m) => [m.material_code.toUpperCase(), m]));

  const importFile = async (f: File) => {
    const fd = new FormData(); fd.set("file", f);
    const r = await parseOpeningAction(fd);
    if (!r.ok) return setErr(r.error);
    const next: Record<string, string> = { ...qty }; const unknown: string[] = [];
    for (const row of r.data) { const m = byCode.get(row.material_code); if (!m) unknown.push(row.material_code); else if (Number.isFinite(row.qty) && row.qty >= 0) next[m.id] = String(row.qty); }
    setQty(next);
    setErr(unknown.length ? `Material tidak dikenal (abaikan / tambahkan dulu di Material Master): ${unknown.join(", ")}` : null);
    toast.success(`${r.data.length - unknown.length} baris terbaca — periksa lalu posting`);
  };

  const items = materials.filter((m) => qty[m.id] && Number(qty[m.id]) > 0 && !has.has(`${loc}|${m.id}`)).map((m) => ({ material_id: m.id, qty: Number(qty[m.id]) }));
  const post = async () => {
    setBusy(true); setErr(null);
    const r = await postOpeningAction({ idempotency_key: idem.key, location_id: loc, as_of: asOf ? new Date(asOf).toISOString() : undefined, items });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`Opening stock terposting (${r.data.lines} material)`); setQty({}); idem.renew(); router.refresh();
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-4 p-4">
        <Field label="Lokasi"><NativeSelect value={loc} onChange={(e) => setLoc(e.target.value)} className="w-64">{locations.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</NativeSelect></Field>
        <Field label="As of (opsional, mundur)" hint="Kosong = sekarang"><Input type="datetime-local" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-56" /></Field>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" asChild><a href="/api/import-template/opening-stock"><Download /> Template</a></Button>
          <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f); }} />
          <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><Upload /> Import Excel</Button>
        </div>
      </Card>
      <Card>
        <CardHeader title="Saldo awal per material" description={`${items.length} material siap diposting`} />
        <div className="max-h-[60vh] overflow-auto scroll-thin">
          <table className="w-full text-sm"><tbody>{materials.map((m) => {
            const done = has.has(`${loc}|${m.id}`);
            return (
              <tr key={m.id} className="border-b border-border">
                <td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{m.material_code}</span> <span className="text-xs text-muted">{m.description}</span></td>
                <td className="w-40 px-3 py-2">{done ? <Badge tone="neutral">Sudah ada histori</Badge> : <Input type="number" min="0" step="any" inputMode="decimal" value={qty[m.id] ?? ""} onChange={(e) => setQty({ ...qty, [m.id]: e.target.value })} className="h-9" />}</td>
                <td className="w-16 px-3 py-2 text-xs text-muted">{m.base_uom}</td>
              </tr>
            );
          })}</tbody></table>
          {materials.length === 0 && <p className="p-6 text-center text-sm text-muted">Belum ada material aktif.</p>}
        </div>
      </Card>
      {err && <ErrorState message={err} />}
      <div className="flex justify-end"><Button size="lg" loading={busy} disabled={!items.length} onClick={post}>Posting opening ({items.length} material)</Button></div>
    </div>
  );
}
